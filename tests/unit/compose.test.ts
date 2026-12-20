import { describe, it, expect } from 'vitest';
import { replyPrefill, validateCompose, fmtListDate, fmtRelative, fmtBytes } from '../../src/lib/server/compose';
import type { ViewMessage } from '../../src/lib/server/parse';

const m: ViewMessage = {
	uid: 4, from: { name: 'Budi', address: 'budi@example.com' },
	to: [{ name: '', address: 'me@example.com' }, { name: '', address: 'Ani@example.com' }],
	cc: [{ name: '', address: 'cc@example.com' }, { name: '', address: 'budi@example.com' }],
	subject: 'Rapat', date: new Date('2026-12-14T10:00:00Z'), html: null, text: 'baris satu\nbaris dua',
	attachments: [], hasRemoteImages: false, messageId: '<m1@x>', references: ['<m0@x>']
};

describe('compose', () => {
	it('reply', () => {
		const p = replyPrefill(m, 'me@example.com', 'balas', 'inbox/4');
		expect(p.subject).toBe('Re: Rapat');
		expect(p.to).toBe('budi@example.com');
		expect(p.inReplyTo).toBe('<m1@x>');
		expect(p.references).toEqual(['<m0@x>', '<m1@x>']);
		expect(p.body).toContain('> baris satu');
	});
	it('reply all excludes self and sender', () => {
		const p = replyPrefill(m, 'me@example.com', 'semua', 'inbox/4');
		expect(p.cc).toBe('Ani@example.com, cc@example.com');
	});
	it('does not double Re:', () => {
		expect(replyPrefill({ ...m, subject: 'Re: Rapat' }, 'x@y.id', 'balas', 'r').subject).toBe('Re: Rapat');
	});
	it('forward', () => {
		const p = replyPrefill(m, 'me@example.com', 'teruskan', 'inbox/4');
		expect(p.subject).toBe('Fwd: Rapat');
		expect(p.fwd).toBe('inbox/4');
		expect(p.to).toBe('');
	});
	it('validation messages', () => {
		expect(validateCompose({ to: '', cc: '', bcc: '', attachBytes: 0 })).toEqual({ ok: false, error: 'Isi penerima email' });
		expect(validateCompose({ to: 'bukan-alamat', cc: '', bcc: '', attachBytes: 0 })).toEqual({ ok: false, error: 'Alamat email tidak valid' });
		expect(validateCompose({ to: 'a@b.id', cc: 'x', bcc: '', attachBytes: 0 })).toEqual({ ok: false, error: 'Alamat email tidak valid' });
		expect(validateCompose({ to: 'a@b.id', cc: '', bcc: '', attachBytes: 26 * 1024 * 1024 })).toEqual({ ok: false, error: 'Lampiran terlalu besar (maks. 25 MB)' });
		expect(validateCompose({ to: 'Budi <a@b.id>, c@d.id', cc: '', bcc: '', attachBytes: 1 })).toMatchObject({ ok: true, to: ['a@b.id', 'c@d.id'] });
	});
	it('list date: today HH.MM, this year "19 Des", older dd/mm/yy', () => {
		const now = new Date('2026-12-19T05:00:00Z');
		expect(fmtListDate(new Date('2026-12-19T03:05:00Z'), now)).toBe('10.05');
		expect(fmtListDate(new Date('2026-12-10T03:05:00Z'), now)).toBe('10 Des');
		expect(fmtListDate(new Date('2026-03-01T03:05:00Z'), now)).toBe('1 Mar');
		expect(fmtListDate(new Date('2025-03-01T03:05:00Z'), now)).toBe('01/03/25');
	});
	it('relative and bytes', () => {
		expect(fmtRelative(1000, 1000 + 5_000)).toBe('baru saja');
		expect(fmtRelative(0, 2 * 3600_000)).toBe('2 jam yang lalu');
		expect(fmtBytes(0)).toBe('0 B');
		expect(fmtBytes(5 * 1024 ** 3)).toBe('5,0 GB');
	});
});

import { validateCompose as vc, MAX_RECIPIENTS } from '../../src/lib/server/compose';
describe('recipient cap', () => {
	const many = (n: number) => Array.from({ length: n }, (_, i) => `u${i}@example.com`).join(', ');
	it('allows up to the cap across To, Cc and Bcc', () => {
		expect(vc({ to: many(30), cc: many(10), bcc: many(10), attachBytes: 0 }).ok).toBe(true);
	});
	it('refuses one over the cap', () => {
		const r = vc({ to: many(MAX_RECIPIENTS), cc: 'x@example.com', bcc: '', attachBytes: 0 });
		expect(r).toEqual({ ok: false, error: `Penerima terlalu banyak (maks. ${MAX_RECIPIENTS})` });
	});
});
