import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { getUser, listUsers, createUser, deleteUser, setPassword, setActive, updateUser, listAliases, getAlias, createAlias, updateAlias, deleteAlias, getSpamGlobal, setSpamGlobal, isStalwart, MailuUnavailable, type MailuUser } from './backend';
import { validateForward, validateReply, validateSpam, validateSpamGlobal, validateProfile, parseQuota, validateAlias, UNSET_START, UNSET_END } from './validate';
import { destroySessionsFor } from './session';
import { limiter } from './ratelimit';
import { UserError } from './errors';
import { getConfig } from './config';

export const MIN_PW = 10;
export const NOT_ALLOWED = 'Tidak bisa dilakukan untuk akun admin';
export const UNAVAILABLE = 'Sedang tidak tersedia';

/** Server-side admin check, every request. Non-admins get a plain 404. */
export function requireAdmin(event: RequestEvent): string {
	if (!event.locals.user?.isAdmin) error(404, 'Tidak ditemukan');
	return event.locals.user.email;
}

export function checkPassword(pw: string, confirm: string): string | null {
	if (pw.length < MIN_PW) return `Password minimal ${MIN_PW} karakter`;
	if (pw !== confirm) return 'Konfirmasi password tidak sama';
	return null;
}

export function normalizeLocalpart(input: string): string | null {
	const v = input.trim().toLowerCase();
	const local = v.includes('@') ? (v.endsWith(`@${getConfig().domain}`) ? v.split('@')[0] : '') : v;
	return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(local) ? local : null;
}

export function publicUser(u: MailuUser) {
	// Never expose the password hash or anything not needed by the UI.
	return {
		email: u.email,
		name: u.displayed_name ?? '',
		comment: u.comment ?? '',
		isAdmin: u.global_admin === true,
		active: u.enabled !== false,
		used: u.quota_bytes_used ?? 0,
		quota: u.quota_bytes ?? 0,
		mustChange: u.change_pw_next_login === true,
		imap: u.enable_imap !== false,
		pop: u.enable_pop !== false,
		fwdOn: u.forward_enabled === true,
		fwdTo: (u.forward_destination ?? []).join(', '),
		fwdKeep: u.forward_keep !== false,
		replyOn: u.reply_enabled === true,
		replySubject: u.reply_subject ?? '',
		replyBody: u.reply_body ?? '',
		replyStart: u.reply_startdate && u.reply_startdate !== UNSET_START ? u.reply_startdate : '',
		replyEnd: u.reply_enddate && u.reply_enddate !== UNSET_END ? u.reply_enddate : '',
		spamOn: u.spam_enabled !== false,
		spamRead: u.spam_mark_as_read === true,
		spamThreshold: u.spam_threshold ?? 80
	};
}

export async function loadAdminPage(event: RequestEvent) {
	requireAdmin(event);
	try {
		const [users, aliases, spamGlobal] = await Promise.all([listUsers(), listAliases(), getSpamGlobal()]);
		const list = users.map(publicUser);
		return {
			unavailable: false as const,
			backend: isStalwart() ? ('stalwart' as const) : ('mailu' as const),
			spamGlobal,
			me: event.locals.user!.email,
			users: list,
			aliases: aliases.map((a) => ({ email: a.email, destination: a.destination ?? [], comment: a.comment ?? '' })),
			stats: {
				total: list.length,
				active: list.filter((u) => u.active).length,
				disabled: list.filter((u) => !u.active).length,
				used: list.reduce((n, u) => n + u.used, 0)
			}
		};
	} catch (e) {
		if (e instanceof MailuUnavailable)
			return { unavailable: true as const, backend: isStalwart() ? ('stalwart' as const) : ('mailu' as const), spamGlobal: null, me: event.locals.user!.email, users: [], aliases: [], stats: { total: 0, active: 0, disabled: 0, used: 0 } };
		throw e;
	}
}

/** Resolve and vet a target for disable/reset/enable. */
async function target(event: RequestEvent, f: FormData) {
	const me = requireAdmin(event);
	const email = String(f.get('email') ?? '').trim().toLowerCase();
	if (!email.endsWith(`@${getConfig().domain}`)) return { err: fail(400, { error: 'Alamat tidak valid' }) };
	if (email === me) return { err: fail(403, { error: NOT_ALLOWED }) };
	const u = await getUser(email);
	if (!u) return { err: fail(404, { error: 'Akun tidak ditemukan' }) };
	if (u.global_admin) return { err: fail(403, { error: NOT_ALLOWED }) };
	return { email, user: u };
}

async function guarded(fn: () => Promise<unknown>) {
	try {
		return await fn();
	} catch (e) {
		if (e instanceof MailuUnavailable) return fail(503, { error: UNAVAILABLE });
		if (e instanceof UserError) return fail(400, { error: e.message });
		throw e;
	}
}

export const adminActions = {
	tambah: async (event: RequestEvent) => {
		requireAdmin(event);
		const f = await event.request.formData();
		const local = normalizeLocalpart(String(f.get('alamat') ?? ''));
		const name = String(f.get('nama') ?? '').trim().slice(0, 100);
		const pw = String(f.get('password') ?? '');
		const quota = parseQuota(String(f.get('kuota') ?? ''), f.get('tanpaBatas') === 'on');
		const values = { alamat: String(f.get('alamat') ?? ''), nama: name, kuota: String(f.get('kuota') ?? ''), tanpaBatas: f.get('tanpaBatas') === 'on' };
		if (!local) return fail(400, { error: 'Alamat tidak valid. Pakai huruf kecil, angka, titik atau strip, dan domain @' + getConfig().domain, values, form: 'tambah' });
		if (!quota.ok) return fail(400, { error: quota.error, values, form: 'tambah' });
		const pwErr = checkPassword(pw, String(f.get('konfirmasi') ?? ''));
		if (pwErr) return fail(400, { error: pwErr, values, form: 'tambah' });
		return guarded(async () => {
			if (await getUser(`${local}@${getConfig().domain}`)) return fail(409, { error: 'Alamat ini sudah dipakai', values, form: 'tambah' });
			const r = await createUser({ localpart: local, displayName: name, password: pw, quotaGb: quota.value / 1024 ** 3, isAdmin: f.get('admin') === 'on' });
			if (r === 'exists') return fail(409, { error: 'Alamat ini sudah dipakai', values, form: 'tambah' });
			// Shown once, so the admin can copy a ready invite. Never stored.
			return { ok: `Email ${local}@${getConfig().domain} dibuat`, form: 'tambah', invite: { email: `${local}@${getConfig().domain}`, name, password: pw, link: getConfig().origin } };
		});
	},
	reset: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			const pwErr = checkPassword(String(f.get('password') ?? ''), String(f.get('konfirmasi') ?? ''));
			if (pwErr) return fail(400, { error: pwErr, form: 'reset', email: t.email });
			await setPassword(t.email, String(f.get('password')));
			destroySessionsFor(t.email);
			limiter.reset(`addr:${t.email}`);
			return { ok: `Password ${t.email} diganti`, email: t.email, form: 'reset' };
		});
	},
	nonaktifkan: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			await setActive(t.email, false);
			destroySessionsFor(t.email);
			return { ok: `${t.email} dinonaktifkan`, email: t.email, form: 'status' };
		});
	},
	hapus: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			if (String(f.get('konfirmasi') ?? '').trim().toLowerCase() !== t.email) return fail(400, { error: 'Ketik alamat email akun ini persis untuk menghapus', form: 'hapus', email: t.email });
			await deleteUser(t.email);
			destroySessionsFor(t.email);
			limiter.reset(`addr:${t.email}`);
			return { ok: `${t.email} dihapus permanen` };
		});
	},
	aktifkan: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			const pwErr = checkPassword(String(f.get('password') ?? ''), String(f.get('konfirmasi') ?? ''));
			if (pwErr) return fail(400, { error: pwErr, form: 'aktifkan', email: t.email });
			await setActive(t.email, true, String(f.get('password')));
			destroySessionsFor(t.email);
			limiter.reset(`addr:${t.email}`);
			return { ok: `${t.email} aktif lagi dengan password baru`, email: t.email, form: 'status' };
		});
	},
	profil: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			const v = validateProfile({ name: String(f.get('nama') ?? ''), comment: String(f.get('komentar') ?? ''), quotaMb: String(f.get('kuota') ?? ''), unlimited: f.get('tanpaBatas') === 'on' });
			if (!v.ok) return fail(400, { error: v.error, form: 'profil', email: t.email });
			await updateUser(t.email, v.value);
			return { ok: 'Profil disimpan', email: t.email, form: 'profil' };
		});
	},
	jadikanAdmin: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			if (f.get('yakin') !== t.email) return fail(400, { error: 'Ketik alamat email akun untuk konfirmasi', email: t.email, form: 'jadikanAdmin' });
			if (!t.user.enabled) return fail(400, { error: 'Aktifkan akun ini dulu sebelum dijadikan admin', email: t.email, form: 'jadikanAdmin' });
			await updateUser(t.email, { global_admin: true });
			destroySessionsFor(t.email);
			return { ok: `${t.email} sekarang admin` };
		});
	},
	keamanan: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			await updateUser(t.email, { change_pw_next_login: f.get('wajib') === 'on', enable_imap: f.get('imap') === 'on', enable_pop: f.get('pop') === 'on' });
			return { ok: 'Keamanan disimpan', email: t.email, form: 'keamanan' };
		});
	},
	penerusan: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			const v = validateForward({ enabled: f.get('aktif') === 'on', destinations: String(f.get('tujuan') ?? ''), keep: f.get('simpan') === 'on' }, t.email, getConfig().domain);
			if (!v.ok) return fail(400, { error: v.error, form: 'penerusan', email: t.email });
			await updateUser(t.email, v.value);
			return { ok: 'Penerusan disimpan', email: t.email, form: 'penerusan' };
		});
	},
	balasan: async (event: RequestEvent) => {
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			const v = validateReply({ enabled: f.get('aktif') === 'on', subject: String(f.get('subjek') ?? ''), body: String(f.get('isi') ?? ''), start: String(f.get('mulai') ?? ''), end: String(f.get('selesai') ?? '') });
			if (!v.ok) return fail(400, { error: v.error, form: 'balasan', email: t.email });
			await updateUser(t.email, v.value);
			return { ok: 'Balasan otomatis disimpan', email: t.email, form: 'balasan' };
		});
	},
	spam: async (event: RequestEvent) => {
		if (isStalwart()) {
			requireAdmin(event);
			return fail(400, { error: 'Pengaturan spam per akun tidak tersedia. Pakai Filter spam di halaman ini.' });
		}
		const f = await event.request.formData();
		return guarded(async () => {
			const t = await target(event, f);
			if (t.err) return t.err;
			const v = validateSpam({ enabled: f.get('aktif') === 'on', markRead: f.get('baca') === 'on', threshold: String(f.get('tingkat') ?? '') });
			if (!v.ok) return fail(400, { error: v.error, form: 'spam', email: t.email });
			await updateUser(t.email, v.value);
			return { ok: 'Pengaturan spam disimpan', email: t.email, form: 'spam' };
		});
	},
	/** Global spam filter (Stalwart): on/off and the score from which mail goes to Junk. */
	spamGlobal: async (event: RequestEvent) => {
		requireAdmin(event);
		if (!isStalwart()) return fail(400, { error: 'Tidak tersedia', form: 'spamGlobal' });
		const f = await event.request.formData();
		const v = validateSpamGlobal({ enabled: f.get('aktif') === 'on', threshold: String(f.get('ambang') ?? '') });
		if (!v.ok) return fail(400, { error: v.error, form: 'spamGlobal' });
		return guarded(async () => {
			await setSpamGlobal(v.value);
			return { ok: 'Filter spam disimpan', form: 'spamGlobal' };
		});
	},
	aliasTambah: async (event: RequestEvent) => {
		requireAdmin(event);
		const f = await event.request.formData();
		const v = validateAlias({ alamat: String(f.get('alamat') ?? ''), tujuan: String(f.get('tujuan') ?? ''), comment: String(f.get('komentar') ?? '') }, getConfig().domain);
		if (!v.ok) return fail(400, { error: v.error, form: 'alias' });
		return guarded(async () => {
			if ((await getUser(v.value.email)) || (await getAlias(v.value.email))) return fail(409, { error: 'Alamat ini sudah dipakai', form: 'alias' });
			if ((await createAlias(v.value)) === 'exists') return fail(409, { error: 'Alamat ini sudah dipakai', form: 'alias' });
			return { ok: `Alias ${v.value.email} dibuat` };
		});
	},
	aliasUbah: async (event: RequestEvent) => {
		requireAdmin(event);
		const f = await event.request.formData();
		const email = String(f.get('email') ?? '').trim().toLowerCase();
		const v = validateAlias({ alamat: email, tujuan: String(f.get('tujuan') ?? ''), comment: String(f.get('komentar') ?? '') }, getConfig().domain);
		if (!v.ok) return fail(400, { error: v.error, form: 'alias', aliasEmail: email });
		return guarded(async () => {
			if (!(await getAlias(v.value.email))) return fail(404, { error: 'Alias tidak ditemukan', form: 'alias' });
			await updateAlias(v.value.email, { destination: v.value.destination, comment: v.value.comment });
			return { ok: `Alias ${v.value.email} disimpan` };
		});
	},
	aliasHapus: async (event: RequestEvent) => {
		requireAdmin(event);
		const f = await event.request.formData();
		const email = String(f.get('email') ?? '').trim().toLowerCase();
		if (!email.endsWith(`@${getConfig().domain}`)) return fail(400, { error: 'Alamat tidak valid' });
		return guarded(async () => {
			if (await getUser(email)) return fail(400, { error: 'Itu bukan alias', form: 'alias' });
			if (!(await getAlias(email))) return fail(404, { error: 'Alias tidak ditemukan', form: 'alias' });
			await deleteAlias(email);
			return { ok: `Alias ${email} dihapus` };
		});
	}
};

export { setPassword, MailuUnavailable };
