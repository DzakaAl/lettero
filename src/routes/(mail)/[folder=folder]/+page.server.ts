import { fail } from '@sveltejs/kit';
import { setSeen, setFlagged, moveTo, deleteForever, type FolderKey } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { parseKeys } from '#lib/server/listing';
import type { RequestEvent } from '@sveltejs/kit';

type Op = (creds: ReturnType<App.Locals['creds']>, folder: FolderKey, uids: number[], f: FormData) => Promise<void>;

const act = (fn: Op) => async (event: RequestEvent) => {
	const f = await event.request.formData();
	const one = f.get('one');
	const groups = parseKeys(one !== null ? [one] : f.getAll('uid'), event.params.folder!);
	if (!groups.size) return fail(400, { error: 'Pilih email dulu' });
	await mailOp(event, async () => {
		for (const [folder, uids] of groups) await fn(event.locals.creds(), folder, uids, f);
	});
	return { ok: true };
};

const TARGETS: Record<string, FolderKey> = { inbox: 'inbox', spam: 'spam', sampah: 'sampah' };

export const actions = {
	sudahBaca: act((c, f, u) => setSeen(c, f, u, true)),
	belumBaca: act((c, f, u) => setSeen(c, f, u, false)),
	spam: act((c, f, u) => moveTo(c, f, u, 'spam')),
	bukanSpam: act((c, f, u) => moveTo(c, f, u, 'inbox')),
	hapus: act((c, f, u) => (f === 'sampah' ? deleteForever(c, f, u) : moveTo(c, f, u, 'sampah'))),
	bintang: async (event: RequestEvent) => {
		const nilai = event.url.searchParams.get('nilai') === '1';
		return act((c, f, u) => setFlagged(c, f, u, nilai))(event);
	},
	pindah: async (event: RequestEvent) => {
		const ke = String((await event.request.clone().formData()).get('ke') ?? '');
		if (!Object.hasOwn(TARGETS, ke)) return fail(400, { error: 'Folder tujuan tidak valid' });
		const to = TARGETS[ke];
		return act(async (c, f, u) => {
			if (to !== f) await moveTo(c, f, u, to);
		})(event);
	}
};
