import { describe, it, expect, beforeEach, vi } from 'vitest';
import { validateLabel, ruleMatches, labelSieve, MAX_LABELS } from '../../src/lib/server/label-rules';
import { sieveScript, forwardScript } from '../../src/lib/server/stalwart';
import { UserError } from '../../src/lib/server/errors';
import type { LabelMeta } from '../../src/lib/server/store';

// In-memory stand-ins for the account backend and the mail server (IMAP).
const st = vi.hoisted(() => ({
	stalwart: true,
	labels: [] as { name: string; from: string[]; subject: string[] }[],
	boxes: ['INBOX', 'Sent'] as string[],
	inbox: [] as { uid: number; from: string; subject: string }[],
	moved: [] as { to: string; uids: number[] }[],
	log: [] as string[],
	failSet: false
}));
vi.mock('../../src/lib/server/backend', () => ({
	isStalwart: () => st.stalwart,
	getLabels: async () => st.labels,
	setLabels: async (_e: string, l: typeof st.labels) => {
		if (st.failSet) throw new Error('stalwart down');
		st.labels = l;
		st.log.push('set:' + l.map((x) => x.name).join('|'));
	}
}));
vi.mock('../../src/lib/server/imap', () => ({
	listMailboxPaths: async () => [...st.boxes],
	createLabelMailbox: async (_c: unknown, n: string) => void (st.boxes.push(n), st.log.push('create:' + n)),
	renameLabelMailbox: async (_c: unknown, a: string, b: string) => void ((st.boxes = st.boxes.map((x) => (x === a ? b : x))), st.log.push(`rename:${a}>${b}`)),
	deleteLabelMailbox: async (_c: unknown, n: string, back: boolean) => void ((st.boxes = st.boxes.filter((x) => x !== n)), st.log.push(`delete:${n}:${back}`)),
	fileInboxInto: async (_c: unknown, n: string, test: (f: string, s: string) => boolean) => {
		const hit = st.inbox.filter((m) => test(m.from, m.subject));
		st.moved.push({ to: n, uids: hit.map((m) => m.uid) });
		return hit.length;
	}
}));
const { addLabel, editLabel, removeLabel } = await import('../../src/lib/server/labels');

const creds = { email: 'budi@example.com', password: 'x' };
const none: LabelMeta[] = [];
const ok = (name: string, from = '', subject = '', others = none) => validateLabel({ name, from, subject }, others);

describe('validateLabel', () => {
	it('accepts a name with address, domain and subject rules; normalises case, bare domains, duplicates, trailing commas', () => {
		const r = ok('  Promo  ', 'Promo@Toko.com, @Tokopedia.com, tokopedia.com,, promo@toko.com,', ' Diskon , voucher, DISKON');
		expect(r).toEqual({ ok: true, value: { name: 'Promo', from: ['promo@toko.com', '@tokopedia.com'], subject: ['Diskon', 'voucher'] } });
	});
	it('refuses empty, too long, reserved, slash/odd characters, leading dot, duplicate (case-insensitive)', () => {
		expect(ok('', 'a@b.com')).toMatchObject({ ok: false });
		expect(ok('   ', 'a@b.com')).toMatchObject({ ok: false });
		expect(ok('x'.repeat(41), 'a@b.com')).toMatchObject({ ok: false });
		expect(ok('x'.repeat(40), 'a@b.com')).toMatchObject({ ok: true });
		for (const n of ['INBOX', 'inbox', 'Sent', 'Drafts', 'Junk', 'Trash', 'Spam', 'Sampah', 'Kotak Masuk', 'Terkirim', 'Draf', 'Berbintang']) expect(ok(n, 'a@b.com'), n).toMatchObject({ ok: false });
		for (const n of ['a/b', 'a\\b', 'a*b', 'a%b', '.rahasia', 'a\u0007b']) expect(ok(n, 'a@b.com'), n).toMatchObject({ ok: false });
		expect(ok('promo', 'a@b.com', '', [{ name: 'Promo', from: ['a@b.com'], subject: [] }])).toEqual({ ok: false, error: 'Label dengan nama itu sudah ada' });
	});
	it('needs at least one rule value and valid addresses', () => {
		expect(ok('A', '', '')).toMatchObject({ ok: false });
		expect(ok('A', ' , ; ', ' , ')).toMatchObject({ ok: false });
		expect(ok('A', 'bukan alamat')).toMatchObject({ ok: false });
		expect(ok('A', 'a@')).toMatchObject({ ok: false });
		expect(ok('A', '@')).toMatchObject({ ok: false });
		expect(ok('A', 'promo')).toMatchObject({ ok: false });
		expect(ok('A', 'a@b.com', 'x'.repeat(101))).toMatchObject({ ok: false });
		expect(ok('A', '', 'satu')).toMatchObject({ ok: true });
	});
	it('keeps quotes, backslashes, unicode and emoji in names and subject words', () => {
		const r = ok('Kantor "A" 🚀', '', 'say "hi", back\\slash, café');
		expect(r).toEqual({ ok: true, value: { name: 'Kantor "A" 🚀', from: [], subject: ['say "hi"', 'back\\slash', 'café'] } });
	});
});

describe('ruleMatches (same rule as the script)', () => {
	const l = { from: ['promo@toko.com', '@tokopedia.com'], subject: ['diskon'] };
	it('matches address, domain and subject, any one, case-insensitive', () => {
		expect(ruleMatches(l, 'Promo@Toko.com', 'x')).toBe(true);
		expect(ruleMatches(l, 'x@tokopedia.com', 'x')).toBe(true);
		expect(ruleMatches(l, 'z@z.com', 'Besar DISKON hari ini')).toBe(true);
	});
	it('does not match near misses', () => {
		expect(ruleMatches(l, 'xpromo@toko.com', 'x')).toBe(false);
		expect(ruleMatches(l, 'a@sub.tokopedia.com', 'x')).toBe(false);
		expect(ruleMatches(l, 'a@xtokopedia.com', 'x')).toBe(false);
		expect(ruleMatches(l, '', 'x')).toBe(false);
	});
});

describe('sieve script', () => {
	const promo: LabelMeta = { name: 'Promo', from: ['@tokopedia.com', 'a@b.com'], subject: ['diskon "besar"'] };
	it('without labels it is exactly the old forward-only script', () => {
		expect(sieveScript(['a@x.com'], true, [])).toBe(forwardScript(['a@x.com'], true));
		expect(forwardScript(['a@x.com'], true)).toBe('require ["copy"];\r\n# lettero-forward\r\nif not header :contains "X-Spam-Status" "Yes" {\r\n  redirect :copy "a@x.com";\r\n}\r\n');
	});
	it('files a label into its folder and stops, inside the not-spam block', () => {
		const s = sieveScript([], true, [promo]);
		expect(s).toContain('require ["copy", "fileinto"];');
		expect(s).toContain('if not header :contains "X-Spam-Status" "Yes" {');
		expect(s).toContain('if anyof (address :domain :is "from" "tokopedia.com", address :is "from" "a@b.com", header :contains "subject" "diskon \\"besar\\"") {');
		expect(s).toContain('fileinto "Promo";');
		expect(s).toContain('stop;');
		expect(s).not.toContain('redirect');
	});
	it('forward comes first, labels keep their stored order, escapes quotes and backslashes in names', () => {
		const s = sieveScript(['a@x.com'], false, [promo, { name: 'Kantor "A"\\', from: ['@kantor.id'], subject: [] }]);
		expect(s.indexOf('redirect "a@x.com";')).toBeLessThan(s.indexOf('fileinto "Promo"'));
		expect(s.indexOf('fileinto "Promo"')).toBeLessThan(s.indexOf('fileinto "Kantor \\"A\\"\\\\"'));
		expect(labelSieve([])).toEqual([]);
	});
});

describe('label orchestration', () => {
	beforeEach(() => {
		st.stalwart = true; st.labels = []; st.boxes = ['INBOX', 'Sent']; st.inbox = []; st.moved = []; st.log = []; st.failSet = false;
	});
	it('add: creates folder, then stores the rule; double submit is refused', async () => {
		await addLabel(creds, { name: 'Promo', from: '@tokopedia.com', subject: '' }, false);
		expect(st.log).toEqual(['create:Promo', 'set:Promo']);
		await expect(addLabel(creds, { name: 'promo', from: '@tokopedia.com', subject: '' }, false)).rejects.toBeInstanceOf(UserError);
		expect(st.labels).toHaveLength(1);
	});
	it('add: nothing is created for invalid input, a taken folder name, or the 30 label limit', async () => {
		await expect(addLabel(creds, { name: 'Inbox', from: 'a@b.com', subject: '' }, false)).rejects.toBeInstanceOf(UserError);
		await expect(addLabel(creds, { name: 'X', from: '', subject: '' }, false)).rejects.toBeInstanceOf(UserError);
		st.boxes.push('Arsip lama');
		await expect(addLabel(creds, { name: 'arsip LAMA', from: 'a@b.com', subject: '' }, false)).rejects.toThrow('Sudah ada folder');
		st.labels = Array.from({ length: MAX_LABELS }, (_, i) => ({ name: `L${i}`, from: ['a@b.com'], subject: [] }));
		await expect(addLabel(creds, { name: 'Baru', from: 'a@b.com', subject: '' }, false)).rejects.toThrow('Maksimal');
		expect(st.log).toEqual([]);
	});
	it('add: when Stalwart refuses the script the new folder is removed again', async () => {
		st.failSet = true;
		await expect(addLabel(creds, { name: 'Promo', from: 'a@b.com', subject: '' }, false)).rejects.toThrow('stalwart down');
		expect(st.boxes).toEqual(['INBOX', 'Sent']);
		expect(st.labels).toEqual([]);
	});
	it('apply to existing mail moves only the matching Kotak Masuk messages', async () => {
		st.inbox = [{ uid: 1, from: 'a@tokopedia.com', subject: 'Hai' }, { uid: 2, from: 'b@other.com', subject: 'Hai' }, { uid: 3, from: 'c@other.com', subject: 'DISKON besar' }];
		const r = await addLabel(creds, { name: 'Promo', from: '@tokopedia.com', subject: 'diskon' }, true);
		expect(r.moved).toBe(2);
		expect(st.moved).toEqual([{ to: 'Promo', uids: [1, 3] }]);
		st.moved = [];
		await addLabel(creds, { name: 'Lain', from: 'z@z.com', subject: '' }, false);
		expect(st.moved).toEqual([]);
	});
	it('edit: renames the folder and rules; unknown label and name clash are refused; a missing folder is recreated', async () => {
		await addLabel(creds, { name: 'Promo', from: 'a@b.com', subject: '' }, false);
		await addLabel(creds, { name: 'Kantor', from: 'k@b.com', subject: '' }, false);
		st.log = [];
		await editLabel(creds, 'Promo', { name: 'Diskon', from: 'a@b.com, c@d.com', subject: '' }, false);
		expect(st.log).toEqual(['rename:Promo>Diskon', 'set:Diskon|Kantor']);
		expect(st.labels[0]).toEqual({ name: 'Diskon', from: ['a@b.com', 'c@d.com'], subject: [] });
		await expect(editLabel(creds, 'Promo', { name: 'X', from: 'a@b.com', subject: '' }, false)).rejects.toThrow('tidak ditemukan');
		await expect(editLabel(creds, 'Diskon', { name: 'kantor', from: 'a@b.com', subject: '' }, false)).rejects.toThrow('sudah ada');
		st.boxes = st.boxes.filter((b) => b !== 'Kantor');
		st.log = [];
		await editLabel(creds, 'Kantor', { name: 'Kantor', from: 'x@b.com', subject: '' }, false);
		expect(st.log).toEqual(['create:Kantor', 'set:Diskon|Kantor']);
	});
	it('delete: rules first, then the folder; can move mail back; deleting twice gives a clean message', async () => {
		await addLabel(creds, { name: 'Promo', from: 'a@b.com', subject: '' }, false);
		st.log = [];
		await removeLabel(creds, 'Promo', true);
		expect(st.log).toEqual(['set:', 'delete:Promo:true']);
		await expect(removeLabel(creds, 'Promo', true)).rejects.toThrow('sudah tidak ada');
	});
	it('every action is refused when the backend is not Stalwart', async () => {
		st.stalwart = false;
		await expect(addLabel(creds, { name: 'A', from: 'a@b.com', subject: '' }, false)).rejects.toBeInstanceOf(UserError);
		await expect(editLabel(creds, 'A', { name: 'A', from: 'a@b.com', subject: '' }, false)).rejects.toBeInstanceOf(UserError);
		await expect(removeLabel(creds, 'A', false)).rejects.toBeInstanceOf(UserError);
		expect(st.log).toEqual([]);
	});
});
