import { fail, type RequestEvent } from '@sveltejs/kit';
import { verifyLogin } from './imap';
import { getUser, updateUser, getLabels, isStalwart, MailuUnavailable } from './backend';
import { addLabel, editLabel, removeLabel } from './labels';
import { isAuthError } from './errors';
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
		const labelsOn = isStalwart();
		return { user: me, wajib: me.mustChange, settings: u ? publicUser(u) : null, unavailable: false, labelsOn, labels: labelsOn ? await getLabels(me.email) : [] };
	} catch (e) {
		if (e instanceof MailuUnavailable) return { user: me, wajib: me.mustChange, settings: null, unavailable: true, labelsOn: false, labels: [] };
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

// ---- labels --------------------------------------------------------------------

const FORM = 'label';
/** Runs one label change and turns its errors into messages the form can show. */
async function labelAction(event: RequestEvent, run: (f: FormData) => Promise<string>) {
	if (event.locals.user!.mustChange) return fail(403, { error: 'Ganti password dulu', form: FORM });
	const f = await event.request.formData();
	try {
		return { ok: await run(f), form: FORM };
	} catch (e) {
		if (e instanceof UserError) return fail(400, { error: e.message, form: FORM, values: { aksi: String(f.get('aksi') ?? ''), lama: String(f.get('lama') ?? ''), nama: String(f.get('nama') ?? ''), dari: String(f.get('dari') ?? ''), subjek: String(f.get('subjek') ?? '') } });
		// Mail server or Stalwart not reachable (or refused): say so, never leak details.
		console.error('label action failed:', (e as Error)?.name ?? 'Error', isAuthError(e) ? 'auth' : '-');
		return fail(503, { error: UNAVAILABLE, form: FORM });
	}
}
const movedMsg = (name: string, moved: number, applied: boolean) => `Label "${name}" disimpan${applied ? `. ${moved} email dipindahkan` : ''}`;
const input = (f: FormData) => ({ name: String(f.get('nama') ?? ''), from: String(f.get('dari') ?? ''), subject: String(f.get('subjek') ?? '') });

export const labelBaru = (event: RequestEvent) =>
	labelAction(event, async (f) => {
		const apply = f.get('terapkan') === 'on';
		const r = await addLabel(event.locals.creds(), input(f), apply);
		return movedMsg(input(f).name.trim(), r.moved, apply);
	});

export const labelUbah = (event: RequestEvent) =>
	labelAction(event, async (f) => {
		const apply = f.get('terapkan') === 'on';
		const r = await editLabel(event.locals.creds(), String(f.get('lama') ?? ''), input(f), apply);
		return movedMsg(input(f).name.trim(), r.moved, apply);
	});

export const labelHapus = (event: RequestEvent) =>
	labelAction(event, async (f) => {
		const name = String(f.get('lama') ?? '');
		await removeLabel(event.locals.creds(), name, f.get('pindah') === 'on');
		return `Label "${name}" dihapus`;
	});
