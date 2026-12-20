import { fail, type RequestEvent } from '@sveltejs/kit';
import { verifyLogin } from './imap';
import { getUser, updateUser, MailuUnavailable } from './backend';
import { getConfig } from './config';
import { validateForward, validateReply } from './validate';
import { destroySessionsFor, setSessionPassword, setMustChange } from './session';
import { checkPassword, UNAVAILABLE, publicUser } from './admin';
import { limiter } from './ratelimit';
import { UserError } from './errors';

export async function changeOwnPassword(event: RequestEvent) {
	const email = event.locals.user!.email;
	const f = await event.request.formData();
	const current = String(f.get('sekarang') ?? '');
	const pw = String(f.get('password') ?? '');
	const err = checkPassword(pw, String(f.get('konfirmasi') ?? ''));
	if (err) return fail(400, { error: err });
	const key = `pw:${email}`;
	if (!limiter.check(key, 5, 15 * 60_000)) return fail(429, { error: 'Terlalu banyak percobaan. Coba lagi nanti.' });
	let ok = false;
	try {
		ok = await verifyLogin(email, current);
	} catch {
		return fail(503, { error: 'Server email sedang tidak bisa dihubungi. Coba lagi nanti.' });
	}
	if (!ok) {
		limiter.fail(key);
		return fail(400, { error: 'Password sekarang salah' });
	}
	try {
		await updateUser(email, { raw_password: pw, change_pw_next_login: false });
	} catch (e) {
		if (e instanceof MailuUnavailable) return fail(503, { error: UNAVAILABLE });
		if (e instanceof UserError) return fail(400, { error: e.message });
		throw e;
	}
	if (event.locals.sid) {
		setSessionPassword(event.locals.sid, pw);
		setMustChange(event.locals.sid, false);
		destroySessionsFor(email, event.locals.sid);
	}
	return { ok: 'Password berhasil diganti' };
}

export async function loadSelf(event: RequestEvent) {
	const me = event.locals.user!;
	try {
		const u = await getUser(me.email);
		return { user: me, wajib: me.mustChange, settings: u ? publicUser(u) : null, unavailable: false };
	} catch (e) {
		if (e instanceof MailuUnavailable) return { user: me, wajib: me.mustChange, settings: null, unavailable: true };
		throw e;
	}
}

async function selfPatch(event: RequestEvent, build: (f: FormData, email: string) => { ok: true; value: Record<string, unknown> } | { ok: false; error: string }, form: string, okMsg: string) {
	const email = event.locals.user!.email;
	if (event.locals.user!.mustChange) return fail(403, { error: 'Ganti password dulu', form });
	const f = await event.request.formData();
	const v = build(f, email);
	if (!v.ok) return fail(400, { error: v.error, form });
	try {
		await updateUser(email, v.value);
	} catch (e) {
		if (e instanceof MailuUnavailable) return fail(503, { error: UNAVAILABLE, form });
		throw e;
	}
	return { ok: okMsg, form };
}

export const saveOwnForward = (event: RequestEvent) =>
	selfPatch(event, (f, email) => validateForward({ enabled: f.get('aktif') === 'on', destinations: String(f.get('tujuan') ?? ''), keep: f.get('simpan') === 'on' }, email, getConfig().domain), 'penerusan', 'Penerusan disimpan');

export const saveOwnReply = (event: RequestEvent) =>
	selfPatch(event, (f) => validateReply({ enabled: f.get('aktif') === 'on', subject: String(f.get('subjek') ?? ''), body: String(f.get('isi') ?? ''), start: String(f.get('mulai') ?? ''), end: String(f.get('selesai') ?? '') }), 'balasan', 'Balasan otomatis disimpan');
