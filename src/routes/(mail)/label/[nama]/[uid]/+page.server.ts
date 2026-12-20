import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { fmtRelative } from '#lib/relative';
import { getMessage, setSeen, setFlagged, moveTo, type FolderKey } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { replyPrefill } from '#lib/server/compose';
import { ownLabel } from '#lib/server/listing';

const uidOf = (params: Record<string, string>) => {
	const uid = Number(params.uid);
	if (!Number.isInteger(uid) || uid < 1) error(404, 'Tidak ditemukan');
	return uid;
};

export const load = async (event) => {
	const name = await ownLabel(event, event.params.nama);
	const uid = uidOf(event.params);
	const showImages = event.url.searchParams.get('gambar') === '1';
	const creds = event.locals.creds();
	let msg;
	try {
		msg = await mailOp(event, () => getMessage(creds, { label: name }, uid, showImages));
	} catch (e) {
		if ((e as Error)?.message === 'NOT_FOUND') error(404, 'Email tidak ditemukan');
		throw e;
	}
	const wasUnread = !msg.seen;
	if (wasUnread) {
		await mailOp(event, () => setSeen(creds, { label: name }, [uid], true)).catch((e) => {
			if (e?.status) throw e;
		});
	}
	const enc = encodeURIComponent(name);
	const ref = `l~${enc}/${uid}`;
	const prefills = {
		balas: replyPrefill(msg, creds.email, 'balas', ref),
		semua: replyPrefill(msg, creds.email, 'semua', ref),
		teruskan: replyPrefill(msg, creds.email, 'teruskan', ref)
	};
	const tz = 'Asia/Jakarta';
	const full = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeStyle: 'short', timeZone: tz }).format(msg.date);
	return {
		view: `label/${enc}`,
		// Not a fixed folder: the message page treats it like any folder that is not Kotak Masuk, Spam or Sampah.
		folder: 'label',
		ref,
		attach: `/lampiran/label/${enc}`,
		folderLabel: name,
		showImages,
		wasUnread,
		me: creds.email,
		prefills,
		hasOthers: prefills.semua.cc.length > 0,
		dateShort: new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(msg.date),
		ago: fmtRelative(msg.date.getTime()),
		msg: { ...msg, text: msg.html ? '' : msg.text, date: full }
	};
};

const go = async (event: RequestEvent, fn: (name: string, uid: number) => Promise<void>) => {
	const name = await ownLabel(event, event.params.nama!);
	const uid = uidOf(event.params as Record<string, string>);
	await mailOp(event, () => fn(name, uid));
	redirect(303, `/label/${encodeURIComponent(name)}`);
};

export const actions = {
	hapus: (e: RequestEvent) => go(e, (n, u) => moveTo(e.locals.creds(), { label: n }, [u], 'sampah')),
	spam: (e: RequestEvent) => go(e, (n, u) => moveTo(e.locals.creds(), { label: n }, [u], 'spam')),
	bukanSpam: (e: RequestEvent) => go(e, (n, u) => moveTo(e.locals.creds(), { label: n }, [u], 'inbox')),
	pindah: async (e: RequestEvent) => {
		const ke = String((await e.request.formData()).get('ke') ?? '');
		if (!['inbox', 'spam', 'sampah'].includes(ke)) return fail(400, { error: 'Folder tujuan tidak valid' });
		return go(e, (n, u) => moveTo(e.locals.creds(), { label: n }, [u], ke as FolderKey));
	},
	belumBaca: (e: RequestEvent) => go(e, (n, u) => setSeen(e.locals.creds(), { label: n }, [u], false)),
	bintang: async (e: RequestEvent) => {
		const name = await ownLabel(e, e.params.nama!);
		const nilai = e.url.searchParams.get('nilai') === '1';
		await mailOp(e, () => setFlagged(e.locals.creds(), { label: name }, [uidOf(e.params as Record<string, string>)], nilai));
		return { ok: true };
	}
};
