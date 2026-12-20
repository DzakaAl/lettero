import { parseAddresses } from './compose';
import { QUOTA_MIN_MB, QUOTA_MAX_MB } from '#lib/quota';

export const UNSET_START = '1900-01-01';
export const UNSET_END = '2999-12-31';

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function validateForward(i: { enabled: boolean; destinations: string; keep: boolean }, self: string, domain: string): Result<{ forward_enabled: boolean; forward_destination: string[]; forward_keep: boolean }> {
	const p = parseAddresses(i.destinations);
	const list = [...new Set(p.list.map((x) => x.toLowerCase()))];
	if (i.enabled) {
		if (p.invalid) return { ok: false, error: 'Alamat tujuan tidak valid' };
		if (!list.length) return { ok: false, error: 'Isi alamat tujuan penerusan' };
		if (list.includes(self.toLowerCase())) return { ok: false, error: 'Tidak bisa meneruskan ke alamat sendiri' };
		if (list.length > 10) return { ok: false, error: 'Maksimal 10 alamat tujuan' };
	} else if (p.invalid) {
		return { ok: false, error: 'Alamat tujuan tidak valid' };
	}
	void domain;
	return { ok: true, value: { forward_enabled: i.enabled, forward_destination: list, forward_keep: i.keep } };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateReply(i: { enabled: boolean; subject: string; body: string; start: string; end: string }): Result<{ reply_enabled: boolean; reply_subject: string; reply_body: string; reply_startdate: string; reply_enddate: string }> {
	const start = i.start.trim() || UNSET_START;
	const end = i.end.trim() || UNSET_END;
	if (!DATE.test(start) || !DATE.test(end) || isNaN(Date.parse(start)) || isNaN(Date.parse(end))) return { ok: false, error: 'Tanggal tidak valid' };
	if (end < start) return { ok: false, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai' };
	if (i.enabled && !i.body.trim()) return { ok: false, error: 'Isi pesan balasan otomatis' };
	return {
		ok: true,
		value: { reply_enabled: i.enabled, reply_subject: i.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 200), reply_body: i.body.slice(0, 5000), reply_startdate: start, reply_enddate: end }
	};
}

export function validateSpam(i: { enabled: boolean; markRead: boolean; threshold: string }): Result<{ spam_enabled: boolean; spam_mark_as_read: boolean; spam_threshold: number }> {
	const t = Math.round(Number(i.threshold));
	if (!Number.isFinite(t) || t < 10 || t > 100) return { ok: false, error: 'Tingkat spam tidak valid' };
	return { ok: true, value: { spam_enabled: i.enabled, spam_mark_as_read: i.markRead, spam_threshold: t } };
}

export function validateSpamGlobal(i: { enabled: boolean; threshold: string }): Result<{ enabled: boolean; threshold: number }> {
	const t = Number(i.threshold);
	if (!Number.isFinite(t) || t < 1 || t > 50) return { ok: false, error: 'Ambang spam harus antara 1 dan 50' };
	return { ok: true, value: { enabled: i.enabled, threshold: Math.round(t * 10) / 10 } };
}

/** Quota from the admin slider: megabytes between the limits, or unlimited (0 bytes). */
export function parseQuota(mb: string, unlimited: boolean): Result<number> {
	if (unlimited) return { ok: true, value: 0 };
	const q = Number(mb);
	if (!Number.isInteger(q) || q < QUOTA_MIN_MB || q > QUOTA_MAX_MB) return { ok: false, error: `Kuota harus antara ${QUOTA_MIN_MB} MB dan ${QUOTA_MAX_MB / 1024} GB` };
	return { ok: true, value: q * 1024 ** 2 };
}

export function validateProfile(i: { name: string; comment: string; quotaMb: string; unlimited: boolean }): Result<{ displayed_name: string; comment: string; quota_bytes: number }> {
	const q = parseQuota(i.quotaMb, i.unlimited);
	if (!q.ok) return q;
	return { ok: true, value: { displayed_name: i.name.trim().slice(0, 100), comment: i.comment.trim().slice(0, 200), quota_bytes: q.value } };
}

export function validateAlias(i: { alamat: string; tujuan: string; comment: string }, domain: string): Result<{ email: string; destination: string[]; comment: string }> {
	const v = i.alamat.trim().toLowerCase();
	const local = v.includes('@') ? (v.endsWith(`@${domain}`) ? v.split('@')[0] : '') : v;
	if (!/^[a-z0-9][a-z0-9._+-]{0,63}$/.test(local)) return { ok: false, error: 'Alamat alias tidak valid' };
	const p = parseAddresses(i.tujuan);
	const dest = [...new Set(p.list.map((x) => x.toLowerCase()))];
	if (p.invalid) return { ok: false, error: 'Alamat tujuan tidak valid' };
	if (!dest.length) return { ok: false, error: 'Isi alamat tujuan alias' };
	if (dest.includes(`${local}@${domain}`)) return { ok: false, error: 'Alias tidak boleh menuju dirinya sendiri' };
	return { ok: true, value: { email: `${local}@${domain}`, destination: dest, comment: i.comment.trim().slice(0, 200) } };
}
