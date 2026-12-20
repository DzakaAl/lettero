import { fail } from '@sveltejs/kit';
import { setSeen, setFlagged, moveTo, type FolderKey } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { ownLabel } from '#lib/server/listing';
import type { RequestEvent } from '@sveltejs/kit';

/** Rows come as "label:<uid>" or a bare uid. */
const uidsOf = (values: FormDataEntryValue[]) => values.map((v) => Number(String(v).split(':').pop())).filter((n) => Number.isInteger(n) && n > 0);

const TARGETS: Record<string, FolderKey> = { inbox: 'inbox', spam: 'spam', sampah: 'sampah' };

type Op = (creds: ReturnType<App.Locals['creds']>, name: string, uids: number[], f: FormData) => Promise<void>;
const act = (fn: Op) => async (event: RequestEvent) => {
	const name = await ownLabel(event, event.params.nama!);
	const f = await event.request.formData();
	const one = f.get('one');
	const uids = uidsOf(one !== null ? [one] : f.getAll('uid'));
	if (!uids.length) return fail(400, { error: 'Pilih email dulu' });
	await mailOp(event, () => fn(event.locals.creds(), name, uids, f));
	return { ok: true };
};

export const actions = {
	sudahBaca: act((c, n, u) => setSeen(c, { label: n }, u, true)),
	belumBaca: act((c, n, u) => setSeen(c, { label: n }, u, false)),
	spam: act((c, n, u) => moveTo(c, { label: n }, u, 'spam')),
	bukanSpam: act((c, n, u) => moveTo(c, { label: n }, u, 'inbox')),
	hapus: act((c, n, u) => moveTo(c, { label: n }, u, 'sampah')),
	bintang: async (event: RequestEvent) => {
		const nilai = event.url.searchParams.get('nilai') === '1';
		return act((c, n, u) => setFlagged(c, { label: n }, u, nilai))(event);
	},
	pindah: async (event: RequestEvent) => {
		const ke = String((await event.request.clone().formData()).get('ke') ?? '');
		if (!Object.hasOwn(TARGETS, ke)) return fail(400, { error: 'Folder tujuan tidak valid' });
		return act((c, n, u) => moveTo(c, { label: n }, u, TARGETS[ke]))(event);
	}
};
