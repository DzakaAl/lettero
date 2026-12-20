import { simpleParser, type AddressObject } from 'mailparser';
import { sanitizeMail } from './sanitize';

export type Addr = { name: string; address: string };
export type ViewMessage = {
	uid: number;
	from: Addr;
	to: Addr[];
	cc: Addr[];
	subject: string;
	date: Date;
	html: string | null;
	text: string;
	attachments: { part: string; filename: string; size: number; contentType: string }[];
	hasRemoteImages: boolean;
	messageId: string | null;
	references: string[];
};

const addrs = (a: AddressObject | AddressObject[] | undefined): Addr[] => {
	if (!a) return [];
	const list = Array.isArray(a) ? a : [a];
	return list.flatMap((o) => o.value.map((v) => ({ name: v.name ?? '', address: v.address ?? '' })));
};

export async function parseMessage(raw: Buffer, uid: number, opts: { showImages: boolean }): Promise<ViewMessage> {
	const m = await simpleParser(raw);
	let html: string | null = null;
	let hasRemoteImages = false;
	if (typeof m.html === 'string' && m.html.trim()) {
		let h = m.html;
		const cids = new Map<string, string>();
		for (const a of m.attachments) {
			if (a.cid && a.contentType.startsWith('image/')) {
				cids.set(a.cid.replace(/^<|>$/g, ''), `data:${a.contentType};base64,${a.content.toString('base64')}`);
			}
		}
		h = h.replace(/cid:([^"'\s)>]+)/gi, (full, id) => cids.get(id) ?? full);
		const s = sanitizeMail(h, opts.showImages);
		html = s.html;
		hasRemoteImages = s.hasRemoteImages;
	}
	const text = m.text?.trim()
		? m.text
		: html
			? htmlToText(html)
			: '';
	const attachments = m.attachments
		.map((a, i) => ({ a, i }))
		.filter(({ a }) => !(a.related && a.cid && html?.includes('data:' + a.contentType)))
		.map(({ a, i }) => ({
			part: String(i),
			filename: a.filename ?? 'lampiran',
			size: a.size ?? a.content.length,
			contentType: a.contentType
		}));
	const from = addrs(m.from)[0] ?? { name: '', address: '' };
	const refs = m.references ? (Array.isArray(m.references) ? m.references : [m.references]) : [];
	return {
		uid,
		from,
		to: addrs(m.to),
		cc: addrs(m.cc),
		subject: m.subject?.trim() ? m.subject : '(tanpa subjek)',
		date: m.date ?? new Date(0),
		html,
		text,
		attachments,
		hasRemoteImages,
		messageId: m.messageId ?? null,
		references: refs
	};
}

export function htmlToText(html: string): string {
	return html
		.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
		.replace(/<br\s*\/?>|<\/(p|div|tr|h\d|li)>/gi, '\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Fetch one attachment by the index used in ViewMessage.attachments[].part */
export async function extractAttachment(raw: Buffer, part: string) {
	const m = await simpleParser(raw);
	const a = m.attachments[Number(part)];
	if (!a) return null;
	return { filename: a.filename ?? 'lampiran', contentType: a.contentType, content: a.content };
}
