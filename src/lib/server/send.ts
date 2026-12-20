import { validateCompose, cleanSubject } from './compose';
import { sendMail, type OutgoingMessage } from './smtp';
import type { Creds } from './imap';

export type ComposeInput = {
	to: string;
	cc: string;
	bcc: string;
	subject: string;
	body: string;
	key: string;
	inReplyTo?: string;
	references?: string[];
	attachments: { filename: string; contentType: string; content: Buffer }[];
};

export async function submitCompose(creds: Creds, i: ComposeInput): Promise<{ ok: true; stored: boolean } | { ok: false; error: string }> {
	const attachBytes = i.attachments.reduce((n, a) => n + a.content.length, 0);
	const v = validateCompose({ to: i.to, cc: i.cc, bcc: i.bcc, attachBytes });
	if (!v.ok) return v;
	const msg: OutgoingMessage = {
		to: v.to,
		cc: v.cc,
		bcc: v.bcc,
		subject: cleanSubject(i.subject),
		text: i.body,
		inReplyTo: i.inReplyTo,
		references: i.references,
		attachments: i.attachments
	};
	const r = await sendMail(creds, msg, i.key);
	return { ok: true, stored: r.stored };
}
