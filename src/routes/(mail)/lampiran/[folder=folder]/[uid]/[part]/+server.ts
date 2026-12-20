import { error } from '@sveltejs/kit';
import { Readable } from 'node:stream';
import { getPart, type FolderKey } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';

export const GET = async (event) => {
	const uid = Number(event.params.uid);
	if (!Number.isInteger(uid) || uid < 1 || !/^\d+(\.\d+)*$/.test(event.params.part)) error(404, 'Tidak ditemukan');
	let p;
	try {
		p = await mailOp(event, () => getPart(event.locals.creds(), event.params.folder as FolderKey, uid, event.params.part));
	} catch (e) {
		if ((e as Error)?.message === 'NOT_FOUND') error(404, 'Tidak ditemukan');
		throw e;
	}
	const safe = p.filename.replace(/[^\w.\- ]+/g, '_');
	return new Response(Readable.toWeb(p.stream) as ReadableStream, {
		headers: {
			// never render attachments inline in our origin
			'Content-Type': 'application/octet-stream',
			'Content-Disposition': `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(p.filename)}`,
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
