import { fail, redirect } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { getMessage, getRaw, saveDraft, deleteDraft, FOLDER_KEYS, type FolderKey, type Box } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { replyPrefill, cleanSubject, parseAddresses, MAX_ATTACH, type Prefill } from '#lib/server/compose';
import { parseMessage, extractAttachment } from '#lib/server/parse';
import { submitCompose } from '#lib/server/send';
import { buildMail } from '#lib/server/smtp';
import { toUserMessage, FULL } from '#lib/server/errors';
import { loadList } from '#lib/server/listing';

/** "inbox/12" for a folder, "l~<encoded label name>/12" for a message in a label. */
function parseRef(ref: string | null): { folder: Box; uid: number } | null {
	if (!ref) return null;
	const [f, u] = ref.split('/');
	const uid = Number(u);
	if (!Number.isInteger(uid) || uid < 1) return null;
	if (f?.startsWith('l~')) {
		try {
			const name = decodeURIComponent(f.slice(2));
			return name ? { folder: { label: name }, uid } : null;
		} catch {
			return null;
		}
	}
	if (!FOLDER_KEYS.includes(f as FolderKey)) return null;
	return { folder: f as FolderKey, uid };
}

export const load = async (event) => {
	const sp = event.url.searchParams;
	const creds = event.locals.creds();
	let pre: Prefill = { to: '', cc: '', subject: '', body: '' };
	let draftUid: number | null = null;
	let fwdNames: string[] = [];
	for (const mode of ['balas', 'semua', 'teruskan'] as const) {
		const r = parseRef(sp.get(mode));
		if (!r) continue;
		const m = await mailOp(event, () => getMessage(creds, r.folder, r.uid, false)).catch(() => null);
		if (m) {
			pre = replyPrefill(m, creds.email, mode, sp.get(mode)!);
			if (mode === 'teruskan') fwdNames = m.attachments.map((a) => a.filename);
		}
		break;
	}
	const d = parseRef(`draf/${sp.get('draf') ?? ''}`);
	if (sp.get('draf') && d) {
		const m = await mailOp(event, async () => parseMessage(await getRaw(creds, 'draf', d.uid), d.uid, { showImages: false })).catch(() => null);
		if (m) {
			draftUid = d.uid;
			pre = {
				to: m.to.map((a) => a.address).join(', '),
				cc: m.cc.map((a) => a.address).join(', '),
				subject: m.subject === '(tanpa subjek)' ? '' : m.subject,
				body: m.text
			};
		}
	}
	return { pre, key: randomUUID(), draftUid, fwdNames, list: await loadList(event, 'inbox') };
};

async function readForm(event: import('@sveltejs/kit').RequestEvent) {
	const f = await event.request.formData();
	const s = (k: string) => String(f.get(k) ?? '');
	const files: { filename: string; contentType: string; content: Buffer }[] = [];
	for (const v of f.getAll('files')) {
		if (v instanceof File && v.size > 0) {
			files.push({ filename: v.name.replace(/[\r\n"]/g, '_') || 'lampiran', contentType: v.type || 'application/octet-stream', content: Buffer.from(await v.arrayBuffer()) });
		}
	}
	return { s, files };
}

export const actions = {
	kirim: async (event) => {
		const { s, files } = await readForm(event);
		const creds = event.locals.creds();
		const values = { to: s('to'), cc: s('cc'), bcc: s('bcc'), subject: s('subject'), body: s('body') };
		const sizeSoFar = files.reduce((n, a) => n + a.content.length, 0);
		if (sizeSoFar > MAX_ATTACH) return fail(400, { error: 'Lampiran terlalu besar (maks. 25 MB)', values });
		let inReplyTo = s('inReplyTo') || undefined;
		let references = s('references') ? s('references').split(/\s+/).filter(Boolean).slice(0, 50) : undefined;
		const attachments = [...files];
		const fwd = parseRef(s('fwd'));
		let res;
		try {
			if (fwd) {
				const raw = await mailOp(event, () => getRaw(creds, fwd.folder, fwd.uid));
				const m = await parseMessage(raw, fwd.uid, { showImages: false });
				for (const a of m.attachments) {
					const x = await extractAttachment(raw, a.part);
					if (x) attachments.push(x);
				}
			}
			res = await mailOp(event, () => submitCompose(creds, { ...values, key: s('key') || 'x', inReplyTo, references, attachments }));
		} catch (e) {
			if ((e as { status?: number })?.status) throw e;
			{ const error = toUserMessage(e); return fail(error === FULL ? 400 : 500, { error, values }); }
		}
		if (!res.ok) return fail(400, { error: res.error, values });
		const du = Number(s('draftUid'));
		if (Number.isInteger(du) && du > 0) {
			await mailOp(event, () => deleteDraft(creds, du)).catch((e) => { if (e?.status) throw e; });
		}
		redirect(303, res.stored ? '/terkirim' : '/terkirim?info=penuh');
	},
	simpan: async (event) => {
		const { s, files } = await readForm(event);
		const creds = event.locals.creds();
		const values = { to: s('to'), cc: s('cc'), bcc: s('bcc'), subject: s('subject'), body: s('body') };
		try {
			const raw = await buildMail(creds, {
				to: parseAddresses(values.to).list,
				cc: parseAddresses(values.cc).list,
				bcc: parseAddresses(values.bcc).list,
				subject: cleanSubject(values.subject),
				text: values.body,
				attachments: files
			}).build();
			const du = Number(s('draftUid'));
			await mailOp(event, () => saveDraft(creds, raw, Number.isInteger(du) && du > 0 ? du : undefined));
		} catch (e) {
			if ((e as { status?: number })?.status) throw e;
			{ const error = toUserMessage(e); return fail(error === FULL ? 400 : 500, { error, values }); }
		}
		redirect(303, '/draf');
	}
};
