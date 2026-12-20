import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import { endpoint, appendSent, type Creds } from './imap';

export type OutgoingMessage = {
	to: string[];
	cc: string[];
	bcc: string[];
	subject: string;
	text: string;
	html?: string;
	inReplyTo?: string;
	references?: string[];
	attachments: { filename: string; contentType: string; content: Buffer }[];
};

const seen = new Map<string, number>();
const TTL = 10 * 60 * 1000;
function prune() {
	const t = Date.now();
	for (const [k, v] of seen) if (t - v > TTL) seen.delete(k);
}

export function buildMail(creds: Creds, msg: OutgoingMessage) {
	return new MailComposer({
		from: creds.email,
		to: msg.to,
		cc: msg.cc,
		bcc: msg.bcc,
		subject: msg.subject,
		text: msg.text,
		html: msg.html,
		inReplyTo: msg.inReplyTo,
		references: msg.references,
		attachments: msg.attachments
	}).compile();
}

/** Resolves after SMTP accepted the mail. stored=false means only the copy in Terkirim failed (e.g. mailbox full); a retry must not resend. */
export async function sendMail(creds: Creds, msg: OutgoingMessage, idempotencyKey: string): Promise<{ stored: boolean }> {
	prune();
	const k = `${creds.email}:${idempotencyKey}`;
	if (seen.has(k)) return { stored: true };
	seen.set(k, Date.now());
	try {
		const ep = endpoint();
		const raw = await buildMail(creds, msg).build();
		const tr = nodemailer.createTransport({
			host: ep.smtp.host,
			port: ep.smtp.port,
			secure: true,
			auth: { user: creds.email, pass: creds.password },
			tls: { rejectUnauthorized: !ep.insecureTls }
		});
		try {
			await tr.sendMail({
				envelope: { from: creds.email, to: [...msg.to, ...msg.cc, ...msg.bcc] },
				raw
			});
		} finally {
			tr.close();
		}
		try {
			await appendSent(creds, raw);
		} catch {
			return { stored: false }; // delivered already: keep the idempotency key
		}
		return { stored: true };
	} catch (e) {
		seen.delete(k);
		throw e;
	}
}
