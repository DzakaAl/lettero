import { error } from '@sveltejs/kit';
import { Readable } from 'node:stream';
import { getPart } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { ownLabel } from '#lib/server/listing';

export const GET = async (event) => {
	const name = await ownLabel(event, event.params.nama);
	const uid = Number(event.params.uid);
	if (!Number.isInteger(uid) || uid < 1 || !/^\d+(\.\d+)*$/.test(event.params.part)) error(404, 'Tidak ditemukan');
	let p;
	try {
		p = await mailOp(event, () => getPart(event.locals.creds(), { label: name }, uid, event.params.part));
	} catch (e) {
		if ((e as Error)?.message === 'NOT_FOUND') error(404, 'Tidak ditemukan');
		throw e;
	}
	const safe = p.filename.replace(/[^\w.\- ]+/g, '_');
	return new Response(Readable.toWeb(p.stream) as ReadableStream, {
		headers: {
			'Content-Type': 'application/octet-stream',
			'Content-Disposition': `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(p.filename)}`,
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
