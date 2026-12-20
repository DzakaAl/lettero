import type { LabelMeta } from './store';
import type { Result } from './validate';

export const MAX_LABELS = 30;
const MAX_VALUES = 20;
const MAX_NAME = 40;
const MAX_VALUE = 100;

/** Names the mail server or the app already uses for folders. */
const RESERVED = ['inbox', 'sent', 'sent items', 'drafts', 'junk', 'junk mail', 'spam', 'trash', 'deleted items', 'archive', 'kotak masuk', 'berbintang', 'starred', 'terkirim', 'draf', 'sampah', 'label'];

const BAD_NAME = /[/\\*%\u0000-\u001f\u007f]/;
const DOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

export const sameName = (a: string, b: string) => a.toLocaleLowerCase('id') === b.toLocaleLowerCase('id');
const splitList = (s: string) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);

export type LabelInput = { name: string; from: string; subject: string };

/** Checks one label. `others` = the user's other labels (the one being edited is left out by the caller). */
export function validateLabel(i: LabelInput, others: LabelMeta[]): Result<LabelMeta> {
	const name = i.name.replace(/\s+/g, ' ').trim();
	if (!name) return { ok: false, error: 'Isi nama label' };
	if ([...name].length > MAX_NAME) return { ok: false, error: `Nama label maksimal ${MAX_NAME} karakter` };
	if (BAD_NAME.test(name)) return { ok: false, error: 'Nama label tidak boleh memuat / \\ * %' };
	if (name.startsWith('.')) return { ok: false, error: 'Nama label tidak boleh diawali titik' };
	if (RESERVED.some((r) => sameName(r, name))) return { ok: false, error: 'Nama itu sudah dipakai folder bawaan. Pilih nama lain.' };
	if (others.some((o) => sameName(o.name, name))) return { ok: false, error: 'Label dengan nama itu sudah ada' };

	const from: string[] = [];
	for (const raw of splitList(i.from)) {
		const v = raw.toLowerCase();
		let norm: string | null = null;
		if (v.startsWith('@')) norm = DOMAIN.test(v.slice(1)) ? v : null;
		else if (!v.includes('@')) norm = DOMAIN.test(v) ? `@${v}` : null;
		else norm = v.length <= 254 && ADDRESS.test(v) ? v : null;
		if (!norm) return { ok: false, error: `"${raw.slice(0, 40)}" bukan alamat atau domain yang valid` };
		if (!from.includes(norm)) from.push(norm);
	}
	const subject: string[] = [];
	for (const raw of splitList(i.subject)) {
		if (/[\u0000-\u001f\u007f]/.test(raw)) return { ok: false, error: 'Kata subjek tidak valid' };
		if ([...raw].length > MAX_VALUE) return { ok: false, error: `Satu kata subjek maksimal ${MAX_VALUE} karakter` };
		if (!subject.some((x) => sameName(x, raw))) subject.push(raw);
	}
	if (!from.length && !subject.length) return { ok: false, error: 'Isi minimal satu aturan: pengirim atau kata di subjek' };
	if (from.length > MAX_VALUES || subject.length > MAX_VALUES) return { ok: false, error: `Maksimal ${MAX_VALUES} nilai per aturan` };
	return { ok: true, value: { name, from, subject } };
}

/** Same logic as the Sieve rule: address :is / domain :is on From, subject :contains, any one is enough, case-insensitive. */
export function ruleMatches(l: Pick<LabelMeta, 'from' | 'subject'>, fromAddress: string, subject: string): boolean {
	const addr = fromAddress.trim().toLowerCase();
	const domain = addr.slice(addr.lastIndexOf('@') + 1);
	const subj = subject.toLowerCase();
	if (addr && l.from.some((f) => (f.startsWith('@') ? f.slice(1) === domain && addr.includes('@') : f === addr))) return true;
	return l.subject.some((w) => subj.includes(w.toLowerCase()));
}

const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** Sieve block for the labels, in stored order: the first label that matches files the mail and stops. */
export function labelSieve(labels: LabelMeta[], indent = '  '): string[] {
	const out: string[] = [];
	for (const l of labels) {
		const tests = [
			...l.from.map((f) => (f.startsWith('@') ? `address :domain :is "from" ${q(f.slice(1))}` : `address :is "from" ${q(f)}`)),
			...l.subject.map((w) => `header :contains "subject" ${q(w)}`)
		];
		if (!tests.length) continue;
		out.push(`${indent}if anyof (${tests.join(', ')}) {`, `${indent}  fileinto ${q(l.name)};`, `${indent}  stop;`, `${indent}}`);
	}
	return out;
}
