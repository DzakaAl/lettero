import type { ViewMessage } from './parse';

export const MAX_ATTACH = 25 * 1024 * 1024;

export type Prefill = {
	to: string;
	cc: string;
	subject: string;
	body: string;
	inReplyTo?: string;
	references?: string[];
	fwd?: string;
};

const fmt = (d: Date) =>
	new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(d);
const who = (a: { name: string; address: string }) => (a.name ? `${a.name} <${a.address}>` : a.address);
const quote = (t: string) => t.split(/\r?\n/).map((l) => `> ${l}`).join('\n');

export function replyPrefill(m: ViewMessage, me: string, mode: 'balas' | 'semua' | 'teruskan', ref: string): Prefill {
	const base = m.subject === '(tanpa subjek)' ? '' : m.subject;
	if (mode === 'teruskan') {
		return {
			to: '',
			cc: '',
			subject: /^fwd:/i.test(base) ? base : `Fwd: ${base}`,
			body: `\n\n---------- Pesan diteruskan ----------\nDari: ${who(m.from)}\nTanggal: ${fmt(m.date)}\nSubjek: ${m.subject}\nKepada: ${m.to.map(who).join(', ')}\n\n${m.text}`,
			fwd: ref
		};
	}
	const meL = me.toLowerCase();
	const sender = m.from.address.toLowerCase();
	let cc: string[] = [];
	if (mode === 'semua') {
		const seen = new Set([meL, sender]);
		for (const a of [...m.to, ...m.cc]) {
			const k = a.address.toLowerCase();
			if (k && !seen.has(k)) {
				seen.add(k);
				cc.push(a.address);
			}
		}
	}
	return {
		to: m.from.address,
		cc: cc.join(', '),
		subject: /^re:/i.test(base) ? base : `Re: ${base}`,
		body: `\n\nPada ${fmt(m.date)}, ${who(m.from)} menulis:\n${quote(m.text)}`,
		inReplyTo: m.messageId ?? undefined,
		references: [...m.references, ...(m.messageId ? [m.messageId] : [])]
	};
}

const ADDR = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
export function parseAddresses(s: string): { list: string[]; invalid: boolean } {
	const parts = s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
	const list: string[] = [];
	let invalid = false;
	for (const p of parts) {
		const m = p.match(/<([^<>]+)>\s*$/);
		const a = (m ? m[1] : p).trim();
		if (ADDR.test(a)) list.push(a);
		else invalid = true;
	}
	return { list, invalid };
}

/** Caps one message's recipients so a stolen session cannot blast spam from our IP. */
export const MAX_RECIPIENTS = 50;

export function validateCompose(f: { to: string; cc: string; bcc: string; attachBytes: number }):
	| { ok: true; to: string[]; cc: string[]; bcc: string[] }
	| { ok: false; error: string } {
	const to = parseAddresses(f.to);
	const cc = parseAddresses(f.cc);
	const bcc = parseAddresses(f.bcc);
	if (!to.list.length && !to.invalid) return { ok: false, error: 'Isi penerima email' };
	if (to.invalid || cc.invalid || bcc.invalid) return { ok: false, error: 'Alamat email tidak valid' };
	if (to.list.length + cc.list.length + bcc.list.length > MAX_RECIPIENTS) return { ok: false, error: `Penerima terlalu banyak (maks. ${MAX_RECIPIENTS})` };
	if (f.attachBytes > MAX_ATTACH) return { ok: false, error: 'Lampiran terlalu besar (maks. 25 MB)' };
	return { ok: true, to: to.list, cc: cc.list, bcc: bcc.list };
}

export function cleanSubject(s: string): string {
	return s.replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
}

const TZ = 'Asia/Jakarta';
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Today: HH.MM; this year: "19 Des"; older: dd/mm/yy. */
export function fmtListDate(d: Date, now = new Date()): string {
	const [y, m, day] = ymd(d).split('-').map(Number);
	const [ny] = ymd(now).split('-').map(Number);
	if (ymd(d) === ymd(now)) {
		const t = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(d);
		return t.replace(':', '.');
	}
	if (y === ny) return `${day} ${MONTHS[m - 1]}`;
	return `${String(day).padStart(2, '0')}/${String(m).padStart(2, '0')}/${String(y).slice(2)}`;
}

export { fmtRelative } from '../relative';

export { fmtBytes } from '../format';
