import { describe, it, expect } from 'vitest';
import { validateForward, validateReply, validateSpam, validateProfile, validateAlias, parseQuota } from '../../src/lib/server/validate';

const D = 'example.com';
describe('validators', () => {
	it('forward: invalid, empty, self refused; ok dedupes', () => {
		expect(validateForward({ enabled: true, destinations: 'abc', keep: true }, 'a@example.com', D)).toEqual({ ok: false, error: 'Alamat tujuan tidak valid' });
		expect(validateForward({ enabled: true, destinations: '', keep: true }, 'a@example.com', D)).toEqual({ ok: false, error: 'Isi alamat tujuan penerusan' });
		expect(validateForward({ enabled: true, destinations: 'A@example.com', keep: true }, 'a@example.com', D)).toEqual({ ok: false, error: 'Tidak bisa meneruskan ke alamat sendiri' });
		expect(validateForward({ enabled: true, destinations: 'x@y.id, X@y.id', keep: false }, 'a@example.com', D)).toMatchObject({ ok: true, value: { forward_destination: ['x@y.id'], forward_keep: false } });
		expect(validateForward({ enabled: false, destinations: '', keep: true }, 'a@example.com', D).ok).toBe(true);
	});
	it('reply: end before start refused, body required, unset dates', () => {
		expect(validateReply({ enabled: true, subject: 's', body: 'b', start: '2026-12-20', end: '2026-12-10' })).toEqual({ ok: false, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai' });
		expect(validateReply({ enabled: true, subject: '', body: '  ', start: '', end: '' })).toEqual({ ok: false, error: 'Isi pesan balasan otomatis' });
		expect(validateReply({ enabled: false, subject: '', body: '', start: '', end: '' })).toMatchObject({ ok: true, value: { reply_startdate: '1900-01-01', reply_enddate: '2999-12-31' } });
		expect(validateReply({ enabled: true, subject: 'x', body: 'b', start: '2026-02-30x', end: '' }).ok).toBe(false);
	});
	it('spam range', () => {
		expect(validateSpam({ enabled: true, markRead: false, threshold: '40' }).ok).toBe(true);
		expect(validateSpam({ enabled: true, markRead: false, threshold: '5' }).ok).toBe(false);
		expect(validateSpam({ enabled: true, markRead: false, threshold: 'x' }).ok).toBe(false);
	});
	it('profile quota', () => {
		expect(validateProfile({ name: ' Budi ', comment: '', quotaMb: '2048', unlimited: false })).toMatchObject({ ok: true, value: { displayed_name: 'Budi', quota_bytes: 2 * 1024 ** 3 } });
		expect(validateProfile({ name: '', comment: '', quotaMb: '', unlimited: true })).toMatchObject({ ok: true, value: { quota_bytes: 0 } });
		expect(validateProfile({ name: '', comment: '', quotaMb: '-1', unlimited: false }).ok).toBe(false);
	});
	it('quota slider limits: 128 MB to 10 GB, whole MB, unlimited wins', () => {
		expect(parseQuota('128', false)).toEqual({ ok: true, value: 128 * 1024 ** 2 });
		expect(parseQuota('512', false)).toEqual({ ok: true, value: 512 * 1024 ** 2 });
		expect(parseQuota('10240', false)).toEqual({ ok: true, value: 10 * 1024 ** 3 });
		for (const bad of ['127', '0', '10241', '', 'abc', '256.5', '-512', 'Infinity', '1e9']) expect(parseQuota(bad, false).ok).toBe(false);
		expect(parseQuota('50', true)).toEqual({ ok: true, value: 0 });
	});
	it('alias', () => {
		expect(validateAlias({ alamat: 'Info', tujuan: 'a@example.com, b@example.com', comment: '' }, D)).toMatchObject({ ok: true, value: { email: 'info@example.com', destination: ['a@example.com', 'b@example.com'] } });
		expect(validateAlias({ alamat: 'x@gmail.com', tujuan: 'a@example.com', comment: '' }, D).ok).toBe(false);
		expect(validateAlias({ alamat: 'info', tujuan: 'zz', comment: '' }, D).ok).toBe(false);
		expect(validateAlias({ alamat: 'info', tujuan: 'info@example.com', comment: '' }, D).ok).toBe(false);
	});
});
