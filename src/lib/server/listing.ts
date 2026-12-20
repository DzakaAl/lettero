import type { RequestEvent } from '@sveltejs/kit';
import { listMessages, listStarred, FOLDERS, PAGE_SIZE, FOLDER_KEYS, type FolderKey, type ViewKey } from './imap';
import { mailOp } from './guard';
import { fmtListDate } from './compose';

export const VIEW_LABELS: Record<ViewKey, string> = { ...Object.fromEntries(FOLDER_KEYS.map((k) => [k, FOLDERS[k].label])), berbintang: 'Berbintang' } as Record<ViewKey, string>;

export async function loadList(event: RequestEvent, view: ViewKey) {
	const q = event.url.searchParams.get('q')?.slice(0, 200) ?? '';
	const hal = Math.max(1, Math.floor(Number(event.url.searchParams.get('hal'))) || 1);
	const creds = event.locals.creds();
	const r = await mailOp(event, () => (view === 'berbintang' ? listStarred(creds, hal, q || undefined) : listMessages(creds, view as FolderKey, hal, q || undefined)));
	const now = new Date();
	return {
		view,
		label: VIEW_LABELS[view],
		q,
		hal,
		pages: Math.max(1, Math.ceil(r.total / PAGE_SIZE)),
		total: r.total,
		unread: view === 'berbintang' ? 0 : r.unreadCounts[view as FolderKey] ?? 0,
		items: r.items.map((i) => ({ ...i, key: `${i.folder}:${i.uid}`, date: fmtListDate(i.date, now) }))
	};
}

/** Parse "folder:uid" keys (or bare uids for the route folder) into per-folder uid lists. */
export function parseKeys(values: FormDataEntryValue[], fallback: string): Map<FolderKey, number[]> {
	const out = new Map<FolderKey, number[]>();
	for (const v of values) {
		const [a, b] = String(v).includes(':') ? String(v).split(':') : [fallback, String(v)];
		const uid = Number(b);
		if (!FOLDER_KEYS.includes(a as FolderKey) || !Number.isInteger(uid) || uid < 1) continue;
		out.set(a as FolderKey, [...(out.get(a as FolderKey) ?? []), uid]);
	}
	return out;
}
