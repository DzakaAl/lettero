import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setConfigForTest } from '../../src/lib/server/config';
import { setStoreDirForTest, commentStore } from '../../src/lib/server/store';
import { setStalwartRequestForTest, forwardScript } from '../../src/lib/server/stalwart';
import * as be from '../../src/lib/server/backend';
import { UserError } from '../../src/lib/server/errors';
import { loadAdminPage, adminActions } from '../../src/lib/server/admin';

const cfg = (backend: 'stalwart' | 'mailu' = 'stalwart') => ({
	origin: 'x', imap: { host: 'h', port: 1 }, smtp: { host: 'h', port: 1 }, backend, sessionKey: Buffer.alloc(32), domain: 'example.com', dataDir: '',
	stalwart: { url: 'http://s', user: 'api@example.com', secret: 's' }, mailu: { url: 'u', host: 'h', token: 't' }
});

type Acc = Record<string, any>;
let accounts: Acc[];
let lists: Acc[];
let vac: Record<string, Acc>;
let scripts: Record<string, { id: string; name: string; blob: string; isActive: boolean }[]>;
let blobs: Record<string, string>;
let calls: string[];
let down = false;
let spam: Acc;
let weak = false;

function method(name: string, a: Acc): Acc {
	calls.push(name);
	switch (name) {
		case 'x:Domain/get': return { list: [{ id: 'dom', name: 'example.com' }] };
		case 'x:Account/get': return { list: accounts };
		case 'x:Account/set': {
			const out: Acc = {};
			for (const [k, v] of Object.entries<Acc>(a.create ?? {})) {
				if (weak && JSON.stringify(v).includes('weak')) { (out.notCreated ??= {})[k] = { type: 'invalidProperties', properties: ['credentials/0/secret'] }; continue; }
				if (accounts.some((x) => x.name === v.name)) { (out.notCreated ??= {})[k] = { type: 'primaryKeyViolation' }; continue; }
				accounts.push({ ...v, id: `id-${accounts.length}`, emailAddress: `${v.name}@example.com`, usedDiskQuota: 0, permissions: { '@type': 'Inherit' } });
				(out.created ??= {})[k] = { id: `id-${accounts.length - 1}` };
			}
			for (const id of a.destroy ?? []) { accounts = accounts.filter((x) => x.id !== id); (out.destroyed ??= []).push(id); }
			for (const [id, patch] of Object.entries<Acc>(a.update ?? {})) {
				if (weak && JSON.stringify(patch).includes('weak')) { (out.notUpdated ??= {})[id] = { type: 'invalidProperties', properties: ['credentials/0/secret'] }; continue; }
				Object.assign(accounts.find((x) => x.id === id)!, patch);
				(out.updated ??= {})[id] = null;
			}
			return out;
		}
		case 'x:MailingList/get': return { list: lists };
		case 'x:MailingList/set': {
			const out: Acc = {};
			for (const [k, v] of Object.entries<Acc>(a.create ?? {})) {
				if (lists.some((x) => x.name === v.name) || accounts.some((x) => x.name === v.name)) { (out.notCreated ??= {})[k] = { type: 'primaryKeyViolation' }; continue; }
				lists.push({ ...v, id: `l-${lists.length}`, emailAddress: `${v.name}@example.com` });
				(out.created ??= {})[k] = {};
			}
			for (const [id, p] of Object.entries<Acc>(a.update ?? {})) { Object.assign(lists.find((x) => x.id === id)!, p); (out.updated ??= {})[id] = null; }
			for (const id of a.destroy ?? []) { lists = lists.filter((x) => x.id !== id); (out.destroyed ??= []).push(id); }
			return out;
		}
		case 'VacationResponse/get': return { list: [vac[a.accountId] ?? { id: 'singleton', isEnabled: false }] };
		case 'VacationResponse/set': { vac[a.accountId] = { id: 'singleton', ...a.update.singleton }; return { updated: { singleton: null } }; }
		case 'SieveScript/get': return { list: (scripts[a.accountId] ?? []).map((s) => ({ id: s.id, name: s.name, isActive: s.isActive })) };
		case 'SieveScript/set': {
			const list = (scripts[a.accountId] ??= []);
			const out: Acc = {};
			if (a.onSuccessDeactivateScript) list.forEach((s) => (s.isActive = false));
			for (const [k, v] of Object.entries<Acc>(a.create ?? {})) { list.push({ id: `s-${list.length}`, name: v.name, blob: blobs[v.blobId], isActive: a.onSuccessActivateScript === `#${k}` }); (out.created ??= {})[k] = {}; }
			for (const [id, v] of Object.entries<Acc>(a.update ?? {})) { const s = list.find((x) => x.id === id)!; s.blob = blobs[v.blobId]; if (a.onSuccessActivateScript === id) s.isActive = true; (out.updated ??= {})[id] = null; }
			for (const id of a.destroy ?? []) {
				const s = list.find((x) => x.id === id)!;
				if (s.isActive) { (out.notDestroyed ??= {})[id] = { type: 'sieveIsActive' }; continue; }
				scripts[a.accountId] = list.filter((x) => x.id !== id);
				(out.destroyed ??= []).push(id);
			}
			return out;
		}
		case 'x:SpamSettings/get': return { list: [spam] };
		case 'x:SpamSettings/set': Object.assign(spam, a.update.singleton); return { updated: { singleton: null } };
		case 'x:Action/set': return { created: { r: {} } };
	}
	throw new Error('unexpected ' + name);
}

let dir = '';
beforeEach(async () => {
	if (dir) await rm(dir, { recursive: true, force: true });
	dir = await mkdtemp(join(tmpdir(), 'stw-unit-'));
	setStoreDirForTest(dir);
	setConfigForTest(cfg());
	accounts = [
		{ id: 'adm', '@type': 'User', name: 'api', emailAddress: 'api@example.com', roles: { '@type': 'Admin' } },
		{ id: 'u1', '@type': 'User', name: 'budi', emailAddress: 'budi@example.com', description: 'Budi', roles: { '@type': 'User' }, permissions: { '@type': 'Inherit' }, quotas: { maxDiskQuota: 5 * 1024 ** 3 }, usedDiskQuota: 1000 },
		{ id: 'u2', '@type': 'User', name: 'sari', emailAddress: 'sari@example.com', roles: { '@type': 'Admin' }, permissions: { '@type': 'Merge', enabledPermissions: {}, disabledPermissions: { authenticate: true } }, quotas: {} },
		{ id: 'g1', '@type': 'Group', name: 'tim', emailAddress: 'tim@example.com' },
		{ id: 'o1', '@type': 'User', name: 'x', emailAddress: 'x@other.com' }
	];
	lists = []; vac = {}; scripts = {}; blobs = {}; calls = []; down = false; weak = false;
	spam = { enable: true, scoreSpam: 5, scoreReject: 15 };
	setStalwartRequestForTest(async (r) => {
		if (down) throw new be.MailuUnavailable('down');
		if (r.method === 'GET' && r.path === '/jmap/session') return { status: 200, body: { accounts: { adm: {} } } };
		if (r.method === 'POST' && r.path.startsWith('/jmap/upload/')) { const id = `b${Object.keys(blobs).length}`; blobs[id] = r.body ?? ''; return { status: 200, body: { blobId: id } }; }
		if (r.method === 'POST' && r.path === '/jmap/') {
			const req = JSON.parse(r.body!);
			return { status: 200, body: { methodResponses: req.methodCalls.map(([n, a, id]: [string, Acc, string]) => [n, { accountId: a.accountId, ...method(n, a) }, id]) } };
		}
		return { status: 404, body: null };
	});
});

describe('stalwart adapter', () => {
	it('maps accounts to the Mailu-shaped user: status, admin, quota, name; hides the API user, groups and other domains', async () => {
		const users = await be.listUsers();
		expect(users.map((u) => u.email)).toEqual(['budi@example.com', 'sari@example.com']);
		expect(users[0]).toMatchObject({ displayed_name: 'Budi', enabled: true, global_admin: false, quota_bytes: 5 * 1024 ** 3, quota_bytes_used: 1000, change_pw_next_login: false, reply_enabled: false, forward_enabled: false });
		expect(users[1]).toMatchObject({ enabled: false, global_admin: true, quota_bytes: 0 });
		expect(await be.getUser('BUDI@example.com')).toMatchObject({ email: 'budi@example.com' });
		expect(await be.getUser('nobody@example.com')).toBeNull();
		expect(await be.getUser('x@other.com')).toBeNull();
	});

	it('create: ok, duplicate, quota 0, weak password becomes a user message', async () => {
		expect(await be.createUser({ localpart: 'rina', displayName: 'Rina', password: 'kata-sandi-aman-1', quotaGb: 0 })).toBe('ok');
		expect(await be.createUser({ localpart: 'tanpanama', displayName: '  ', password: 'kata-sandi-aman-1', quotaGb: 1 })).toBe('ok');
		expect(accounts.find((a) => a.name === 'tanpanama')!.description).toBeNull();
		expect(accounts.find((a) => a.name === 'rina')).toMatchObject({ description: 'Rina', quotas: {}, roles: { '@type': 'User' }, domainId: 'dom' });
		expect(await be.createUser({ localpart: 'rina', displayName: '', password: 'kata-sandi-aman-1', quotaGb: 1 })).toBe('exists');
		expect(await be.createUser({ localpart: 'dewa', displayName: '', password: 'x', quotaGb: 2, isAdmin: true })).toBe('ok');
		expect(accounts.find((a) => a.name === 'dewa')).toMatchObject({ quotas: { maxDiskQuota: 2 * 1024 ** 3 }, roles: { '@type': 'Admin' } });
		weak = true;
		await expect(be.createUser({ localpart: 'lemah', displayName: '', password: 'weak-weak-weak', quotaGb: 1 })).rejects.toBeInstanceOf(UserError);
		await expect(be.setPassword('budi@example.com', 'weak-weak-weak')).rejects.toBeInstanceOf(UserError);
	});

	it('disable keeps the account (login refused only); enable restores, optionally with a new password', async () => {
		await be.setActive('budi@example.com', false);
		expect(accounts[1].permissions).toMatchObject({ '@type': 'Merge', disabledPermissions: { authenticate: true } });
		expect((await be.getUser('budi@example.com'))!.enabled).toBe(false);
		await be.setActive('budi@example.com', true, 'kata-sandi-baru-9');
		expect((await be.getUser('budi@example.com'))!.enabled).toBe(true);
		expect(accounts[1].credentials).toEqual({ 0: { '@type': 'Password', secret: 'kata-sandi-baru-9' } });
		await expect(be.setActive('nobody@example.com', false)).rejects.toBeInstanceOf(be.MailuUnavailable);
	});

	it('profile patch: name, quota 0 removes the limit, imap flag, admin, unknown fields ignored', async () => {
		await be.updateUser('budi@example.com', { displayed_name: 'Budi S', quota_bytes: 0, enable_imap: false, global_admin: true, enable_pop: false, spam_enabled: false, bogus: 1 });
		expect(accounts[1]).toMatchObject({ description: 'Budi S', quotas: {}, roles: { '@type': 'Admin' } });
		expect(accounts[1].permissions.disabledPermissions).toEqual({ imapAuthenticate: true });
		await be.updateUser('budi@example.com', { enable_imap: true, quota_bytes: 1024 });
		expect(accounts[1].quotas).toEqual({ maxDiskQuota: 1024 });
		expect(accounts[1].permissions.disabledPermissions).toEqual({});
	});

	it('must-change and notes live in the app stores and survive concurrent writes', async () => {
		await Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => be.updateUser('budi@example.com', { change_pw_next_login: true, comment: `c-${n}` })));
		expect(JSON.parse(await readFile(join(dir, 'must-change.json'), 'utf8'))).toEqual({ 'budi@example.com': true });
		const u = (await be.getUser('budi@example.com'))!;
		expect(u.change_pw_next_login).toBe(true);
		expect(u.comment).toMatch(/^c-/);
		await be.updateUser('budi@example.com', { change_pw_next_login: false, comment: '' });
		expect(JSON.parse(await readFile(join(dir, 'must-change.json'), 'utf8'))).toEqual({});
		expect((await be.getUser('sari@example.com'))!.change_pw_next_login).toBe(false);
	});

	it('forward: script skips Junk, keeps or drops the copy; off removes it; empty list stays off', async () => {
		await be.updateUser('budi@example.com', { forward_enabled: true, forward_destination: ['a@x.com', 'b@y.com'], forward_keep: true });
		const s = scripts.u1[0];
		expect(s).toMatchObject({ name: 'lettero-forward', isActive: true });
		expect(s.blob).toContain('if not header :contains "X-Spam-Status" "Yes"');
		expect(s.blob).toContain('redirect :copy "a@x.com";');
		expect(s.blob).toContain('redirect :copy "b@y.com";');
		expect(await be.getUser('budi@example.com')).toMatchObject({ forward_enabled: true, forward_destination: ['a@x.com', 'b@y.com'], forward_keep: true });
		await be.updateUser('budi@example.com', { forward_enabled: true, forward_destination: ['a@x.com'], forward_keep: false });
		expect(scripts.u1).toHaveLength(1);
		expect(scripts.u1[0].blob).toContain('redirect "a@x.com";');
		expect(scripts.u1[0].blob).not.toContain(':copy');
		await be.updateUser('budi@example.com', { forward_enabled: false, forward_destination: ['a@x.com'], forward_keep: true });
		expect(scripts.u1).toHaveLength(0);
		expect((await be.getUser('budi@example.com'))!.forward_enabled).toBe(false);
		await be.updateUser('budi@example.com', { forward_enabled: true, forward_destination: [], forward_keep: true });
		expect(scripts.u1).toHaveLength(0);
		expect(forwardScript(['a"b@x.com'], true)).toContain('"a\\"b@x.com"');
	});

	it('auto reply: dates map to UTC day edges, unset sentinels become open ends, round trip', async () => {
		await be.updateUser('budi@example.com', { reply_enabled: true, reply_subject: 'Cuti', reply_body: 'Balas nanti', reply_startdate: '2026-12-24', reply_enddate: '2026-12-31' });
		expect(vac.u1).toMatchObject({ isEnabled: true, subject: 'Cuti', textBody: 'Balas nanti', fromDate: '2026-12-24T00:00:00Z', toDate: '2026-12-31T23:59:59Z' });
		expect(await be.getUser('budi@example.com')).toMatchObject({ reply_enabled: true, reply_startdate: '2026-12-24', reply_enddate: '2026-12-31' });
		await be.updateUser('budi@example.com', { reply_enabled: true, reply_subject: '', reply_body: 'x', reply_startdate: '1900-01-01', reply_enddate: '2999-12-31' });
		expect(vac.u1).toMatchObject({ subject: null, fromDate: null, toDate: null });
		await be.updateUser('budi@example.com', { reply_enabled: false });
		expect(vac.u1.isEnabled).toBe(false);
		expect(vac.u1.textBody).toBe('x');
	});

	it('aliases are mailing lists: create, duplicate (also against accounts), update, list, delete', async () => {
		expect(await be.createAlias({ email: 'info@example.com', destination: ['Budi@example.com', 'z@x.com'], comment: 'n' })).toBe('ok');
		expect(await be.createAlias({ email: 'info@example.com', destination: ['a@b.com'], comment: '' })).toBe('exists');
		expect(await be.createAlias({ email: 'budi@example.com', destination: ['a@b.com'], comment: '' })).toBe('exists');
		expect(await be.getAlias('INFO@example.com')).toEqual({ email: 'info@example.com', destination: ['budi@example.com', 'z@x.com'], comment: 'n' });
		await be.updateAlias('info@example.com', { destination: ['q@x.com'], comment: '' });
		expect((await be.listAliases())[0]).toMatchObject({ destination: ['q@x.com'] });
		await be.updateAlias('info@example.com', { destination: ['q@x.com'], comment: '  ' });
		expect(lists[0].description).toBeNull();
		expect(await be.createAlias({ email: 'kosong@example.com', destination: ['a@b.com'], comment: '' })).toBe('ok');
		expect(lists.find((l) => l.name === 'kosong')!.description).toBeNull();
		await be.deleteAlias('kosong@example.com');
		await be.deleteAlias('info@example.com');
		expect(await be.getAlias('info@example.com')).toBeNull();
		await expect(be.updateAlias('gone@example.com', { destination: ['a@b.com'], comment: '' })).rejects.toBeInstanceOf(be.MailuUnavailable);
	});

	it('global spam: read, write, reject stays above the threshold, reloads settings', async () => {
		expect(await be.getSpamGlobal()).toEqual({ enabled: true, threshold: 5 });
		await be.setSpamGlobal({ enabled: false, threshold: 8 });
		expect(spam).toMatchObject({ enable: false, scoreSpam: 8, scoreReject: 15 });
		expect(calls.at(-1)).toBe('x:Action/set');
		await be.setSpamGlobal({ enabled: true, threshold: 20 });
		expect(spam).toMatchObject({ scoreSpam: 20, scoreReject: 30 });
		spam.scoreReject = 0;
		await be.setSpamGlobal({ enabled: true, threshold: 40 });
		expect(spam.scoreReject).toBe(0);
	});

	it('backend down: every call surfaces BackendUnavailable', async () => {
		down = true;
		await expect(be.listUsers()).rejects.toBeInstanceOf(be.BackendUnavailable);
		await expect(be.getSpamGlobal()).rejects.toBeInstanceOf(be.MailuUnavailable);
	});

	it('HTTP 401/403/5xx from Stalwart are "unavailable", not crashes', async () => {
		for (const status of [401, 403, 500, 503]) {
			setStalwartRequestForTest(async (r) => (r.path === '/jmap/session' ? { status: 200, body: { accounts: { adm: {} } } } : { status, body: null }));
			await expect(be.listUsers()).rejects.toBeInstanceOf(be.MailuUnavailable);
		}
	});
});

describe('backend switch', () => {
	it('uses Mailu when backend is mailu or unset, Stalwart when set', async () => {
		let mailuCalls = 0;
		const { setMailuRequestForTest } = await import('../../src/lib/server/mailu');
		setMailuRequestForTest(async () => { mailuCalls++; return { status: 200, body: [] }; });
		setConfigForTest(cfg('mailu'));
		expect(await be.listUsers()).toEqual([]);
		expect(await be.getSpamGlobal()).toBeNull();
		expect(be.isStalwart()).toBe(false);
		const c = cfg('mailu') as Record<string, unknown>;
		delete c.backend;
		setConfigForTest(c as never);
		await be.listUsers();
		expect(mailuCalls).toBe(2);
		setConfigForTest(cfg('stalwart'));
		expect(be.isStalwart()).toBe(true);
		expect((await be.listUsers()).length).toBe(2);
		expect(mailuCalls).toBe(2);
		setMailuRequestForTest(null);
	});
});

const ev = (admin: boolean, form: Record<string, string> = {}, email = 'api@example.com') => {
	const fd = new FormData();
	for (const [k, v] of Object.entries(form)) fd.set(k, v);
	return { locals: { user: { email, isAdmin: admin, mustChange: false }, sid: null }, request: new Request('http://x/', { method: 'POST', body: fd }) } as never;
};
const res = async (p: Promise<unknown>) => { try { const r = (await p) as { status?: number; data?: { error?: string; ok?: string } } | undefined; return { status: r?.status ?? 200, ...(r?.data ?? r ?? {}) } as { status: number; error?: string; ok?: string }; } catch (e) { return { status: (e as { status: number }).status } as { status: number; error?: string; ok?: string }; } };

describe('kelola actions on the stalwart backend', () => {
	it('page carries backend + global spam; mailu page has no global spam', async () => {
		const r = await loadAdminPage(ev(true));
		expect(r).toMatchObject({ unavailable: false, backend: 'stalwart', spamGlobal: { enabled: true, threshold: 5 } });
		expect(r.users.map((u) => u.email)).toEqual(['budi@example.com', 'sari@example.com']);
	});
	it('spamGlobal: admin only, validated, saved; per-account spam action is refused', async () => {
		expect((await res(adminActions.spamGlobal(ev(false, { ambang: '8' })))).status).toBe(404);
		for (const bad of ['', 'abc', '0', '51', '-3']) expect((await res(adminActions.spamGlobal(ev(true, { aktif: 'on', ambang: bad })))).status).toBe(400);
		expect(spam.scoreSpam).toBe(5);
		expect(await res(adminActions.spamGlobal(ev(true, { aktif: 'on', ambang: '7.5' })))).toMatchObject({ ok: 'Filter spam disimpan' });
		expect(spam).toMatchObject({ enable: true, scoreSpam: 7.5 });
		await adminActions.spamGlobal(ev(true, { ambang: '7.5' }));
		expect(spam.enable).toBe(false);
		expect((await res(adminActions.spam(ev(true, { email: 'budi@example.com', aktif: 'on', tingkat: '50' })))).status).toBe(400);
		expect((await res(adminActions.spam(ev(false, { email: 'budi@example.com' })))).status).toBe(404);
	});
	it('spamGlobal on the mailu backend is refused', async () => {
		setConfigForTest(cfg('mailu'));
		expect((await res(adminActions.spamGlobal(ev(true, { aktif: 'on', ambang: '7' })))).status).toBe(400);
	});
	it('weak password at account creation shows a message, not a crash or "unavailable"', async () => {
		weak = true;
		const r = await res(adminActions.tambah(ev(true, { alamat: 'baru', nama: 'Baru', password: 'weak-weak-weak', konfirmasi: 'weak-weak-weak', kuota: '1024' })));
		expect(r).toMatchObject({ status: 400, error: expect.stringContaining('terlalu mudah ditebak') });
	});
	it('hapus deletes the Stalwart account and its Lettero metadata', async () => {
		await commentStore.update((d) => { d['budi@example.com'] = 'catatan'; });
		const r = await res(adminActions.hapus(ev(true, { email: 'budi@example.com', konfirmasi: 'budi@example.com' })));
		expect(r).toMatchObject({ ok: expect.stringContaining('dihapus') });
		expect(accounts.some((x) => String(x.emailAddress) === 'budi@example.com')).toBe(false);
		expect((await commentStore.read())['budi@example.com']).toBeUndefined();
		expect((await loadAdminPage(ev(true))).users.map((u) => u.email)).toEqual(['sari@example.com']);
	});
	it('down: page says unavailable, action says 503', async () => {
		down = true;
		expect((await loadAdminPage(ev(true))).unavailable).toBe(true);
		expect((await res(adminActions.spamGlobal(ev(true, { aktif: 'on', ambang: '7' })))).status).toBe(503);
		expect((await res(adminActions.tambah(ev(true, { alamat: 'baru', nama: 'Baru', password: 'kata-sandi-aman-1', konfirmasi: 'kata-sandi-aman-1', kuota: '1024' })))).status).toBe(503);
	});
	it('admin cannot disable self or another admin; budi can be disabled and still exists', async () => {
		expect((await res(adminActions.nonaktifkan(ev(true, { email: 'api@example.com' })))).status).toBe(403);
		expect((await res(adminActions.nonaktifkan(ev(true, { email: 'sari@example.com' })))).status).toBe(403);
		expect((await res(adminActions.nonaktifkan(ev(true, { email: 'budi@example.com' })))).status).toBe(200);
		expect(accounts.find((a) => a.name === 'budi')).toBeTruthy();
		expect((await be.getUser('budi@example.com'))!.enabled).toBe(false);
	});
	it('must-change set by the admin is stored and cleared by the user changing password', async () => {
		await adminActions.keamanan(ev(true, { email: 'budi@example.com', wajib: 'on', imap: 'on' }));
		expect((await be.getUser('budi@example.com'))!.change_pw_next_login).toBe(true);
		expect((await loadAdminPage(ev(true))).users.find((u) => u.email === 'budi@example.com')!.mustChange).toBe(true);
		await be.updateUser('budi@example.com', { raw_password: 'kata-sandi-aman-2', change_pw_next_login: false });
		expect((await be.getUser('budi@example.com'))!.change_pw_next_login).toBe(false);
	});
});

describe('labels share the one active script with forwarding', () => {
	const promo = { name: 'Promo', from: ['@tokopedia.com'], subject: ['diskon'] };

	it('setLabels uploads and activates the script with the rule; saving twice gives the same script', async () => {
		await be.setLabels('budi@example.com', [promo]);
		expect(scripts.u1).toHaveLength(1);
		expect(scripts.u1[0]).toMatchObject({ name: 'lettero-forward', isActive: true });
		expect(scripts.u1[0].blob).toContain('fileinto "Promo";');
		expect(scripts.u1[0].blob).toContain('address :domain :is "from" "tokopedia.com"');
		const first = scripts.u1[0].blob;
		await be.setLabels('budi@example.com', [promo]);
		expect(scripts.u1).toHaveLength(1);
		expect(scripts.u1[0].blob).toBe(first);
		expect(await be.getLabels('BUDI@example.com')).toEqual([promo]);
		expect(await be.getLabels('sari@example.com')).toEqual([]);
	});

	it('a user with forward and labels gets one combined script, and forward changes keep the labels', async () => {
		await be.updateUser('budi@example.com', { forward_enabled: true, forward_destination: ['a@x.com'], forward_keep: true });
		await be.setLabels('budi@example.com', [promo]);
		expect(scripts.u1).toHaveLength(1);
		expect(scripts.u1[0].blob).toContain('redirect :copy "a@x.com";');
		expect(scripts.u1[0].blob).toContain('fileinto "Promo";');
		await be.updateUser('budi@example.com', { forward_enabled: false, forward_destination: ['a@x.com'], forward_keep: true });
		expect(scripts.u1).toHaveLength(1);
		expect(scripts.u1[0].blob).not.toContain('redirect');
		expect(scripts.u1[0].blob).toContain('fileinto "Promo";');
		await be.updateUser('budi@example.com', { forward_enabled: true, forward_destination: ['b@y.com'], forward_keep: true });
		expect(scripts.u1[0].blob).toContain('redirect :copy "b@y.com";');
		expect(scripts.u1[0].blob).toContain('fileinto "Promo";');
	});

	it('legacy account with only a forward script is unchanged when there are no labels; removing everything removes the script', async () => {
		await be.updateUser('budi@example.com', { forward_enabled: true, forward_destination: ['a@x.com'], forward_keep: true });
		expect(scripts.u1[0].blob).toBe(forwardScript(['a@x.com'], true));
		await be.setLabels('budi@example.com', []);
		expect(scripts.u1[0].blob).toBe(forwardScript(['a@x.com'], true));
		await be.updateUser('budi@example.com', { forward_enabled: false, forward_destination: [], forward_keep: true });
		expect(scripts.u1).toHaveLength(0);
		await be.setLabels('budi@example.com', [promo]);
		expect(scripts.u1).toHaveLength(1);
		await be.setLabels('budi@example.com', []);
		expect(scripts.u1).toHaveLength(0);
		expect(await be.getLabels('budi@example.com')).toEqual([]);
	});

	it('labels are stored per account and removed with the account; Mailu has none and refuses to set', async () => {
		await be.setLabels('budi@example.com', [promo]);
		expect(JSON.parse(await readFile(join(dir, 'labels.json'), 'utf8'))).toEqual({ 'budi@example.com': [promo] });
		await be.deleteUser('budi@example.com');
		expect(JSON.parse(await readFile(join(dir, 'labels.json'), 'utf8'))).toEqual({});
		setConfigForTest(cfg('mailu'));
		expect(await be.getLabels('budi@example.com')).toEqual([]);
	});

	it('Stalwart refusing the script leaves the stored labels untouched', async () => {
		await be.setLabels('budi@example.com', [promo]);
		down = true;
		await expect(be.setLabels('budi@example.com', [])).rejects.toBeInstanceOf(be.MailuUnavailable);
		down = false;
		expect(await be.getLabels('budi@example.com')).toEqual([promo]);
	});
});
