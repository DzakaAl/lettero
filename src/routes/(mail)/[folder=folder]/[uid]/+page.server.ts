import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { fmtRelative } from '#lib/relative';
import { getMessage, setSeen, setFlagged, moveTo, deleteForever, FOLDER_KEYS, type FolderKey } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { replyPrefill } from '#lib/server/compose';
import { VIEW_LABELS } from '#lib/server/listing';

/** In Berbintang the uid segment is "<folder>-<uid>"; elsewhere a plain number. */
function target(params: Record<string, string>): { view: string; folder: FolderKey; uid: number } {
	let folder = params.folder;
	let raw = params.uid;
	if (folder === 'berbintang') {
		const [f, u] = raw.split('-');
		folder = f;
		raw = u ?? '';
	}
	const uid = Number(raw);
	if (!FOLDER_KEYS.includes(folder as FolderKey) || !Number.isInteger(uid) || uid < 1) error(404, 'Tidak ditemukan');
	return { view: params.folder, folder: folder as FolderKey, uid };
}

export const load = async (event) => {
	const { view, folder, uid } = target(event.params);
	const showImages = event.url.searchParams.get('gambar') === '1';
	const creds = event.locals.creds();
	let msg;
	try {
		msg = await mailOp(event, () => getMessage(creds, folder, uid, showImages));
	} catch (e) {
		if ((e as Error)?.message === 'NOT_FOUND') error(404, 'Email tidak ditemukan');
		throw e;
	}
	const wasUnread = !msg.seen;
	if (wasUnread) {
		await mailOp(event, () => setSeen(creds, folder, [uid], true)).catch((e) => {
			if (e?.status) throw e;
		});
	}
	const ref = `${folder}/${uid}`;
	const prefills = {
		balas: replyPrefill(msg, creds.email, 'balas', ref),
		semua: replyPrefill(msg, creds.email, 'semua', ref),
		teruskan: replyPrefill(msg, creds.email, 'teruskan', ref)
	};
	const tz = 'Asia/Jakarta';
	const full = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeStyle: 'short', timeZone: tz }).format(msg.date);
	return {
		view,
		folder,
		ref,
		attach: `/lampiran/${folder}`,
		folderLabel: VIEW_LABELS[folder],
		showImages,
		wasUnread,
		me: creds.email,
		prefills,
		hasOthers: prefills.semua.cc.length > 0,
		// When HTML exists only the sanitised HTML goes to the browser (the auto-made text copy may hold raw script text and tracker URLs).
		dateShort: new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(msg.date).replace(/\./g, '.'),
		ago: fmtRelative(msg.date.getTime()),
		msg: { ...msg, text: msg.html ? '' : msg.text, date: full }
	};
};

const go = async (event: RequestEvent, fn: (folder: FolderKey, uid: number) => Promise<void>) => {
	const { view, folder, uid } = target(event.params as Record<string, string>);
	await mailOp(event, () => fn(folder, uid));
	redirect(303, `/${view}`);
};

export const actions = {
	hapus: (e: RequestEvent) => go(e, (f, u) => (f === 'sampah' ? deleteForever(e.locals.creds(), f, [u]) : moveTo(e.locals.creds(), f, [u], 'sampah'))),
	spam: (e: RequestEvent) => go(e, (f, u) => moveTo(e.locals.creds(), f, [u], 'spam')),
	bukanSpam: (e: RequestEvent) => go(e, (f, u) => moveTo(e.locals.creds(), f, [u], 'inbox')),
	pindah: async (e: RequestEvent) => {
		const f = await e.request.formData();
		const ke = String(f.get('ke') ?? '');
		if (!['inbox', 'spam', 'sampah'].includes(ke)) return fail(400, { error: 'Folder tujuan tidak valid' });
		return go(e, (fo, u) => moveTo(e.locals.creds(), fo, [u], ke as FolderKey));
	},
	belumBaca: (e: RequestEvent) => go(e, (f, u) => setSeen(e.locals.creds(), f, [u], false)),
	bintang: async (e: RequestEvent) => {
		const { folder, uid } = target(e.params as Record<string, string>);
		const nilai = e.url.searchParams.get('nilai') === '1';
		await mailOp(e, () => setFlagged(e.locals.creds(), folder, [uid], nilai));
		return { ok: true };
	}
};
