import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setConfigForTest } from '../../src/lib/server/config';
import { setMailuRequestForTest } from '../../src/lib/server/mailu';
import * as sess from '../../src/lib/server/session';
import { loadAdminPage, adminActions } from '../../src/lib/server/admin';
import { changeOwnPassword, saveOwnForward, saveOwnReply, loadSelf } from '../../src/lib/server/admin-self';
import { limiter } from '../../src/lib/server/ratelimit';

vi.mock('../../src/lib/server/imap', () => ({ verifyLogin: async (_e: string, p: string) => p === 'lama-benar-123' }));

setConfigForTest({ origin: 'x', imap: { host: 'h', port: 1 }, smtp: { host: 'h', port: 1 }, mailu: { url: 'u', host: 'h', token: 't' }, sessionKey: Buffer.alloc(32), domain: 'example.com' });

type U = { email: string; displayed_name: string; global_admin: boolean; enabled: boolean; enable_imap: boolean; quota_bytes: number; quota_bytes_used: number };
let db: Record<string, U>;
let calls: { method: string; path: string; body?: Record<string, unknown> }[];
const mk = (email: string, o: Partial<U> = {}): U => ({ email, displayed_name: '', global_admin: false, enabled: true, enable_imap: true, quota_bytes: 0, quota_bytes_used: 0, ...o });
let down = false;
let aliases: Record<string, { email: string; destination: string[]; comment: string }>;

beforeEach(() => {
	sess.setKeyForTest(Buffer.alloc(32, 5));
	sess._clear();
	limiter.reset('pw:admin@example.com');
	down = false;
	aliases = {};
	calls = [];
	db = { 'admin@example.com': mk('admin@example.com', { global_admin: true }), 'boss@example.com': mk('boss@example.com', { global_admin: true }), 'budi@example.com': mk('budi@example.com', { displayed_name: 'Budi', quota_bytes: 5 * 1024 ** 3 }), 'x@other.com': mk('x@other.com') };
	setMailuRequestForTest(async (method, path, body) => {
		calls.push({ method, path, body: body as never });
		if (down) throw new (await import('../../src/lib/server/mailu')).MailuUnavailable('down');
		if (path === '/alias' && method === 'GET') return { status: 200, body: Object.values(aliases) };
		if (path === '/alias' && method === 'POST') { const b = body as { email: string; destination: string[]; comment: string }; if (aliases[b.email]) return { status: 409, body: null }; aliases[b.email] = b; return { status: 200, body: null }; }
		const am = path.match(/^\/alias\/(.+)$/);
		if (am) {
			const e = decodeURIComponent(am[1]);
			if (method === 'GET') return aliases[e] ? { status: 200, body: aliases[e] } : { status: 404, body: null };
			if (!aliases[e]) return { status: 404, body: null };
			if (method === 'PATCH') { Object.assign(aliases[e], body); return { status: 200, body: null }; }
			if (method === 'DELETE') { delete aliases[e]; return { status: 200, body: null }; }
		}
		if (method === 'GET' && path === '/user') return { status: 200, body: Object.values(db) };
		const m = path.match(/^\/user\/(.+)$/);
		if (m) {
			const e = decodeURIComponent(m[1]);
			if (method === 'GET') return db[e] ? { status: 200, body: db[e] } : { status: 404, body: null };
			if (method === 'PATCH') { Object.assign(db[e], body); return { status: 200, body: null }; }
			if (method === 'DELETE') { if (!db[e]) return { status: 404, body: null }; delete db[e]; return { status: 200, body: null }; }
		}
		if (method === 'POST' && path === '/user') {
			const b = body as { email: string };
			if (db[b.email]) return { status: 409, body: null };
			db[b.email] = mk(b.email); return { status: 200, body: null };
		}
		return { status: 404, body: null };
	});
});

const ev = (admin: boolean, form: Record<string, string> = {}, email = 'admin@example.com', sid: string | null = null) => {
	const fd = new FormData();
	for (const [k, v] of Object.entries(form)) fd.set(k, v);
	return { locals: { user: { email, isAdmin: admin }, sid }, request: new Request('http://x/', { method: 'POST', body: fd }) } as never;
};
const status = async (p: Promise<unknown>) => { try { const r = (await p) as { status?: number } | undefined; return r?.status ?? 200; } catch (e) { return (e as { status: number }).status; } };

describe('admin access', () => {
	it('non-admin gets 404 for load and every action', async () => {
		expect(await status(loadAdminPage(ev(false)))).toBe(404);
		for (const a of Object.values(adminActions)) expect(await status(a(ev(false, { email: 'budi@example.com' })))).toBe(404);
		expect(calls.length).toBe(0);
	});
	it('admin sees users of the domain only with name/usage/status', async () => {
		const r = await loadAdminPage(ev(true));
		expect(r.users.map((u) => u.email)).toEqual(['admin@example.com', 'boss@example.com', 'budi@example.com']);
		expect(r.users.find((u) => u.email === 'budi@example.com')).toMatchObject({ name: 'Budi', active: true, quota: 5 * 1024 ** 3 });
	});
	it('API down -> unavailable page', async () => {
		down = true;
		expect((await loadAdminPage(ev(true))).unavailable).toBe(true);
	});
});

describe('create', () => {
	const f = { alamat: 'Siti', nama: 'Siti', password: 'rahasia-panjang', konfirmasi: 'rahasia-panjang', kuota: '2048' };
	it('creates, lowercased, quota in bytes', async () => {
		const r = (await adminActions.tambah(ev(true, f))) as { ok: string };
		expect(r.ok).toContain('siti@example.com');
		expect(db['siti@example.com']).toBeTruthy();
		expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ email: 'siti@example.com', quota_bytes: 2 * 1024 ** 3 });
	});
	it('returns a one-time invite with link, address and password', async () => {
		const r = (await adminActions.tambah(ev(true, f))) as { invite: { email: string; password: string; link: string; name: string } };
		expect(r.invite).toEqual({ email: 'siti@example.com', name: 'Siti', password: 'rahasia-panjang', link: 'x' });
	});
	it('failed create returns no invite', async () => {
		const r = (await adminActions.tambah(ev(true, { ...f, alamat: 'budi' }))) as { data: Record<string, unknown> };
		expect(r.data.invite).toBeUndefined();
	});
	it('existing / short / mismatch / bad address', async () => {
		const data = async (form: Record<string, string>) => ((await adminActions.tambah(ev(true, form))) as { data: { error: string } }).data.error;
		expect(await data({ ...f, alamat: 'budi' })).toBe('Alamat ini sudah dipakai');
		expect(await data({ ...f, password: 'pendek', konfirmasi: 'pendek' })).toBe('Password minimal 10 karakter');
		expect(await data({ ...f, konfirmasi: 'beda-panjang-ya' })).toBe('Konfirmasi password tidak sama');
		expect(await data({ ...f, alamat: 'a b' })).toContain('Alamat tidak valid');
		expect(await data({ ...f, alamat: 'x@other.com' })).toContain('Alamat tidak valid');
	});
	it('unlimited checkbox = stored as 0', async () => {
		await adminActions.tambah(ev(true, { ...f, kuota: '512', tanpaBatas: 'on' }));
		expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ quota_bytes: 0 });
	});
	it('quota outside 128 MB..10 GB is refused, nothing created', async () => {
		for (const kuota of ['0', '64', '20480', '']) {
			const r = (await adminActions.tambah(ev(true, { ...f, kuota }))) as { status: number; data: { error: string } };
			expect(r.status).toBe(400);
			expect(r.data.error).toContain('Kuota harus antara');
		}
		expect(calls.find((c) => c.method === 'POST')).toBeUndefined();
	});
	it('default 512 MB', async () => {
		await adminActions.tambah(ev(true, { ...f, kuota: '512' }));
		expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ quota_bytes: 512 * 1024 ** 2 });
	});
});

describe('disable / reset / enable', () => {
	it('disable calls Mailu and kills sessions', async () => {
		const sid = sess.createSession('budi@example.com', 'p', false);
		await adminActions.nonaktifkan(ev(true, { email: 'budi@example.com' }));
		expect(db['budi@example.com'].enabled).toBe(false);
		expect(sess.getSession(sid)).toBeNull();
	});
	it('cannot disable self or another admin (403 + message)', async () => {
		for (const email of ['admin@example.com', 'boss@example.com']) {
			const r = (await adminActions.nonaktifkan(ev(true, { email }))) as { status: number; data: { error: string } };
			expect(r.status).toBe(403);
			expect(r.data.error).toBe('Tidak bisa dilakukan untuk akun admin');
			const r2 = (await adminActions.reset(ev(true, { email, password: 'abcdefghijk', konfirmasi: 'abcdefghijk' }))) as { status: number };
			expect(r2.status).toBe(403);
		}
		expect(db['boss@example.com'].enabled).toBe(true);
	});
	it('reset password validated, kills sessions', async () => {
		const sid = sess.createSession('budi@example.com', 'p', false);
		const bad = (await adminActions.reset(ev(true, { email: 'budi@example.com', password: 'abcdefghijk', konfirmasi: 'zzz' }))) as { data: { error: string } };
		expect(bad.data.error).toBe('Konfirmasi password tidak sama');
		expect(sess.getSession(sid)).not.toBeNull();
		await adminActions.reset(ev(true, { email: 'budi@example.com', password: 'abcdefghijk', konfirmasi: 'abcdefghijk' }));
		expect(calls.some((c) => c.method === 'PATCH' && (c.body as { raw_password?: string })?.raw_password === 'abcdefghijk')).toBe(true);
		expect(sess.getSession(sid)).toBeNull();
	});
	it('enable requires new password', async () => {
		db['budi@example.com'].enabled = false;
		const bad = (await adminActions.aktifkan(ev(true, { email: 'budi@example.com', password: '', konfirmasi: '' }))) as { data: { error: string } };
		expect(bad.data.error).toBe('Password minimal 10 karakter');
		expect(db['budi@example.com'].enabled).toBe(false);
		await adminActions.aktifkan(ev(true, { email: 'budi@example.com', password: 'password-baru-1', konfirmasi: 'password-baru-1' }));
		expect(db['budi@example.com'].enabled).toBe(true);
	});
	it('reset and enable clear a stale login limiter for that address', async () => {
		for (let i = 0; i < 12; i++) limiter.fail('addr:budi@example.com');
		expect(limiter.check('addr:budi@example.com', 10, 3600_000)).toBe(false);
		await adminActions.reset(ev(true, { email: 'budi@example.com', password: 'abcdefghijk', konfirmasi: 'abcdefghijk' }));
		expect(limiter.check('addr:budi@example.com', 10, 3600_000)).toBe(true);
		for (let i = 0; i < 12; i++) limiter.fail('addr:budi@example.com');
		db['budi@example.com'].enabled = false;
		await adminActions.aktifkan(ev(true, { email: 'budi@example.com', password: 'password-baru-1', konfirmasi: 'password-baru-1' }));
		expect(limiter.check('addr:budi@example.com', 10, 3600_000)).toBe(true);
	});
	it('other domain target refused', async () => {
		expect(await status(adminActions.nonaktifkan(ev(true, { email: 'x@other.com' })))).toBe(400);
	});
	it('API down on action -> Sedang tidak tersedia', async () => {
		down = true;
		const r = (await adminActions.nonaktifkan(ev(true, { email: 'budi@example.com' }))) as { status: number; data: { error: string } };
		expect(r.data.error).toBe('Sedang tidak tersedia');
	});
});

describe('own password', () => {
	it('needs current password, then updates and drops other sessions only', async () => {
		const mine = sess.createSession('admin@example.com', 'lama-benar-123', true);
		const other = sess.createSession('admin@example.com', 'lama-benar-123', true);
		const wrong = (await changeOwnPassword(ev(true, { sekarang: 'salah', password: 'baru-panjang-123', konfirmasi: 'baru-panjang-123' }, 'admin@example.com', mine))) as { data: { error: string } };
		expect(wrong.data.error).toBe('Password sekarang salah');
		expect(sess.getSession(other)).not.toBeNull();
		const ok = (await changeOwnPassword(ev(true, { sekarang: 'lama-benar-123', password: 'baru-panjang-123', konfirmasi: 'baru-panjang-123' }, 'admin@example.com', mine))) as { ok: string };
		expect(ok.ok).toBeTruthy();
		expect(db['admin@example.com']).toMatchObject({ raw_password: 'baru-panjang-123', change_pw_next_login: false });
		expect(sess.getSession(other)).toBeNull();
		expect(sess.getSession(mine)!.password()).toBe('baru-panjang-123');
	});
	it('short new password rejected', async () => {
		const r = (await changeOwnPassword(ev(false, { sekarang: 'lama-benar-123', password: 'pendek', konfirmasi: 'pendek' }))) as { data: { error: string } };
		expect(r.data.error).toBe('Password minimal 10 karakter');
	});
});


describe('round 2 per-account settings and aliases', () => {
	const call = async (name: keyof typeof adminActions, form: Record<string, string>, admin = true) => (await adminActions[name](ev(admin, form))) as { status?: number; ok?: string; data?: { error: string } };
	it('non-admin gets 404 on every new action', async () => {
		for (const n of ['profil', 'keamanan', 'penerusan', 'balasan', 'spam', 'aliasTambah', 'aliasUbah', 'aliasHapus'] as const) expect(await status(adminActions[n](ev(false, { email: 'budi@example.com' })))).toBe(404);
	});
	it('profil saves name/comment/quota', async () => {
		const r = await call('profil', { email: 'budi@example.com', nama: 'Budi S', komentar: 'tim', kuota: '3072' });
		expect(r.ok).toBeTruthy();
		expect(db['budi@example.com']).toMatchObject({ displayed_name: 'Budi S', comment: 'tim', quota_bytes: 3 * 1024 ** 3 });
	});
	it('profil refuses quota below 128 MB, accepts unlimited', async () => {
		expect((await call('profil', { email: 'budi@example.com', nama: 'B', komentar: '', kuota: '100' })).data?.error).toContain('Kuota harus antara');
		expect(db['budi@example.com'].quota_bytes).toBe(5 * 1024 ** 3);
		await call('profil', { email: 'budi@example.com', nama: 'B', komentar: '', kuota: '', tanpaBatas: 'on' });
		expect(db['budi@example.com'].quota_bytes).toBe(0);
	});
	it('keamanan toggles flags', async () => {
		await call('keamanan', { email: 'budi@example.com', wajib: 'on' });
		expect(db['budi@example.com']).toMatchObject({ change_pw_next_login: true, enable_imap: false, enable_pop: false });
	});
	it('penerusan: invalid and self refused, valid saved', async () => {
		expect((await call('penerusan', { email: 'budi@example.com', aktif: 'on', tujuan: 'abc' })).data!.error).toBe('Alamat tujuan tidak valid');
		expect((await call('penerusan', { email: 'budi@example.com', aktif: 'on', tujuan: 'budi@example.com' })).data!.error).toBe('Tidak bisa meneruskan ke alamat sendiri');
		await call('penerusan', { email: 'budi@example.com', aktif: 'on', tujuan: 'x@y.id', simpan: 'on' });
		expect(db['budi@example.com']).toMatchObject({ forward_enabled: true, forward_destination: ['x@y.id'], forward_keep: true });
	});
	it('balasan: end before start refused', async () => {
		expect((await call('balasan', { email: 'budi@example.com', aktif: 'on', isi: 'cuti', mulai: '2026-12-20', selesai: '2026-12-01' })).data!.error).toContain('Tanggal selesai');
		await call('balasan', { email: 'budi@example.com', aktif: 'on', isi: 'cuti', mulai: '2026-12-20', selesai: '2026-12-30' });
		expect(db['budi@example.com']).toMatchObject({ reply_enabled: true, reply_enddate: '2026-12-30' });
	});
	it('spam threshold', async () => {
		await call('spam', { email: 'budi@example.com', aktif: 'on', tingkat: '60' });
		expect(db['budi@example.com']).toMatchObject({ spam_threshold: 60, spam_enabled: true });
	});
	it('per-account edits refuse self and other admins', async () => {
		for (const n of ['profil', 'keamanan', 'penerusan', 'balasan', 'spam'] as const) {
			expect((await call(n, { email: 'boss@example.com', kuota: '1024', tujuan: 'x@y.id', tingkat: '40', isi: 'x' })).status).toBe(403);
			expect((await call(n, { email: 'admin@example.com', kuota: '1024', tujuan: 'x@y.id', tingkat: '40', isi: 'x' })).status).toBe(403);
		}
	});
	it('alias: add, duplicate, collision with mailbox, edit, delete; mail untouched', async () => {
		expect((await call('aliasTambah', { alamat: 'Info', tujuan: 'budi@example.com' })).ok).toContain('info@example.com');
		expect((await call('aliasTambah', { alamat: 'info', tujuan: 'budi@example.com' })).data!.error).toBe('Alamat ini sudah dipakai');
		expect((await call('aliasTambah', { alamat: 'budi', tujuan: 'admin@example.com' })).data!.error).toBe('Alamat ini sudah dipakai');
		expect((await call('aliasTambah', { alamat: 'x', tujuan: 'zzz' })).data!.error).toBe('Alamat tujuan tidak valid');
		await call('aliasUbah', { email: 'info@example.com', tujuan: 'budi@example.com, admin@example.com' });
		expect(aliases['info@example.com'].destination).toEqual(['budi@example.com', 'admin@example.com']);
		expect((await call('aliasHapus', { email: 'budi@example.com' })).data!.error).toBe('Itu bukan alias');
		expect((await call('aliasHapus', { email: 'info@example.com' })).ok).toContain('dihapus');
		expect(aliases['info@example.com']).toBeUndefined();
		expect(db['budi@example.com']).toBeTruthy();
	});
	it('loadAdminPage hides password hash and exposes stats', async () => {
		(db['budi@example.com'] as never as { password: string }).password = '$2b$secret';
		db['budi@example.com'].enabled = false;
		const r = await loadAdminPage(ev(true));
		expect(JSON.stringify(r)).not.toContain('secret');
		expect(r.stats).toMatchObject({ total: 3, active: 2, disabled: 1 });
	});
});


describe('own settings and forced password change', () => {
	const mine = (form: Record<string, string>, must = false, sid: string | null = null) => {
		const e = ev(false, form, 'budi@example.com', sid) as unknown as { locals: { user: { mustChange: boolean } } };
		e.locals.user.mustChange = must;
		return e as never;
	};
	it('own forward: self and invalid refused, valid saved on own account only', async () => {
		expect(((await saveOwnForward(mine({ aktif: 'on', tujuan: 'budi@example.com' }))) as { data: { error: string } }).data.error).toBe('Tidak bisa meneruskan ke alamat sendiri');
		expect(((await saveOwnForward(mine({ aktif: 'on', tujuan: 'abc' }))) as { data: { error: string } }).data.error).toBe('Alamat tujuan tidak valid');
		await saveOwnForward(mine({ aktif: 'on', tujuan: 'x@y.id', simpan: 'on', email: 'admin@example.com' }));
		expect(db['budi@example.com'].forward_enabled).toBe(true);
		expect(db['admin@example.com'].forward_enabled).toBeUndefined();
	});
	it('own auto-reply: end before start refused', async () => {
		expect(((await saveOwnReply(mine({ aktif: 'on', isi: 'cuti', mulai: '2026-12-20', selesai: '2026-12-01' }))) as { data: { error: string } }).data.error).toContain('Tanggal selesai');
	});
	it('user who must change password cannot edit other settings, and the flag clears after change', async () => {
		expect(((await saveOwnForward(mine({ aktif: 'on', tujuan: 'x@y.id' }, true))) as { status: number }).status).toBe(403);
		db['budi@example.com'].change_pw_next_login = true;
		const sid = sess.createSession('budi@example.com', 'lama-benar-123', false, true);
		expect(sess.getSession(sid)!.mustChange).toBe(true);
		await changeOwnPassword(mine({ sekarang: 'lama-benar-123', password: 'baru-panjang-123', konfirmasi: 'baru-panjang-123' }, true, sid));
		expect(sess.getSession(sid)!.mustChange).toBe(false);
		expect(db['budi@example.com'].change_pw_next_login).toBe(false);
	});
	it('loadSelf returns own settings without hash', async () => {
		const q = await loadSelf({ ...(mine({}) as object), url: new URL('http://x/pengaturan?wajib=1') } as never);
		expect(q.wajib).toBe(false); // query string alone must not show the banner
		const r = await loadSelf({ ...(mine({}, true) as object), url: new URL('http://x/pengaturan') } as never);
		expect(r.wajib).toBe(true);
		expect(r.settings!.email).toBe('budi@example.com');
	});
});

describe('admin rights', () => {
	const f = { alamat: 'rina', nama: 'Rina', password: 'rahasia-panjang', konfirmasi: 'rahasia-panjang', kuota: '1024' };
	it('new account is not admin unless the box is ticked', async () => {
		await adminActions.tambah(ev(true, f));
		expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ global_admin: false });
		calls = [];
		await adminActions.tambah(ev(true, { ...f, alamat: 'rani', admin: 'on' }));
		expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ global_admin: true });
	});
	it('jadikanAdmin needs the typed address, then promotes and ends the sessions', async () => {
		const sid = sess.createSession('budi@example.com', 'p', false);
		const bad = (await adminActions.jadikanAdmin(ev(true, { email: 'budi@example.com', yakin: 'budi' }))) as { status: number };
		expect(bad.status).toBe(400);
		expect(db['budi@example.com'].global_admin).toBe(false);
		const r = (await adminActions.jadikanAdmin(ev(true, { email: 'budi@example.com', yakin: 'budi@example.com' }))) as { ok: string };
		expect(r.ok).toContain('sekarang admin');
		expect(db['budi@example.com'].global_admin).toBe(true);
		expect(sess.getSession(sid)).toBeNull();
	});
	it('refused for non-admins, for self, other admins and disabled accounts', async () => {
		expect(await status(adminActions.jadikanAdmin(ev(false, { email: 'budi@example.com', yakin: 'budi@example.com' }, 'budi@example.com')))).toBe(404);
		expect(await status(adminActions.jadikanAdmin(ev(true, { email: 'admin@example.com', yakin: 'admin@example.com' })))).toBe(403);
		expect(await status(adminActions.jadikanAdmin(ev(true, { email: 'boss@example.com', yakin: 'boss@example.com' })))).toBe(403);
		db['budi@example.com'].enabled = false;
		expect(await status(adminActions.jadikanAdmin(ev(true, { email: 'budi@example.com', yakin: 'budi@example.com' })))).toBe(400);
		expect(db['budi@example.com'].global_admin).toBe(false);
	});
});

describe('delete account', () => {
	it('deletes after typed confirmation and kills sessions', async () => {
		const sid = sess.createSession('budi@example.com', 'p', false);
		const r = (await adminActions.hapus(ev(true, { email: 'budi@example.com', konfirmasi: ' Budi@Example.com ' }))) as { ok: string };
		expect(r.ok).toContain('dihapus');
		expect(db['budi@example.com']).toBeUndefined();
		expect(sess.getSession(sid)).toBeNull();
	});
	it('wrong or empty confirmation deletes nothing', async () => {
		for (const konfirmasi of ['', 'budi', 'boss@example.com']) {
			const r = (await adminActions.hapus(ev(true, { email: 'budi@example.com', konfirmasi }))) as { status: number; data: { error: string } };
			expect(r.status).toBe(400);
		}
		expect(db['budi@example.com']).toBeTruthy();
		expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
	});
	it('cannot delete self, another admin, other domain or a missing account', async () => {
		for (const email of ['admin@example.com', 'boss@example.com']) expect(await status(adminActions.hapus(ev(true, { email, konfirmasi: email })))).toBe(403);
		expect(await status(adminActions.hapus(ev(true, { email: 'x@other.com', konfirmasi: 'x@other.com' })))).toBe(400);
		expect(await status(adminActions.hapus(ev(true, { email: 'nobody@example.com', konfirmasi: 'nobody@example.com' })))).toBe(404);
		expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
	});
	it('non-admin gets 404 and nothing is deleted', async () => {
		expect(await status(adminActions.hapus(ev(false, { email: 'budi@example.com', konfirmasi: 'budi@example.com' }, 'budi@example.com')))).toBe(404);
		expect(db['budi@example.com']).toBeTruthy();
	});
	it('second delete of the same account is a clean 404', async () => {
		await adminActions.hapus(ev(true, { email: 'budi@example.com', konfirmasi: 'budi@example.com' }));
		expect(await status(adminActions.hapus(ev(true, { email: 'budi@example.com', konfirmasi: 'budi@example.com' })))).toBe(404);
	});
	it('API down -> Sedang tidak tersedia, nothing deleted', async () => {
		down = true;
		const r = (await adminActions.hapus(ev(true, { email: 'budi@example.com', konfirmasi: 'budi@example.com' }))) as { data: { error: string } };
		expect(r.data.error).toBe('Sedang tidak tersedia');
	});
});
