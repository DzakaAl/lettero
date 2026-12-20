import type { RequestEvent } from '@sveltejs/kit';
import { listMessages, listStarred, FOLDERS, PAGE_SIZE, FOLDER_KEYS, type FolderKey, type ViewKey } from './imap';
import { mailOp } from './guard';
import { fmtListDate } from './compose';
import { error } from '@sveltejs/kit';
import { getLabels, isStalwart } from './backend';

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

/** The label of this user with exactly this name, or a 404 (also for Mailu, and for another user's label: names are looked up per account). */
export async function ownLabel(event: RequestEvent, name: string): Promise<string> {
	if (isStalwart()) {
		const l = (await getLabels(event.locals.user!.email)).find((x) => x.name === name);
		if (l) return l.name;
	}
	error(404, 'Tidak ditemukan');
}

export async function loadLabelList(event: RequestEvent, name: string) {
	await ownLabel(event, name);
	const q = event.url.searchParams.get('q')?.slice(0, 200) ?? '';
	const hal = Math.max(1, Math.floor(Number(event.url.searchParams.get('hal'))) || 1);
	const creds = event.locals.creds();
	const r = await mailOp(event, () => listMessages(creds, { label: name }, hal, q || undefined));
	const now = new Date();
	return {
		view: `label/${encodeURIComponent(name)}`,
		label: name,
		q,
		hal,
		pages: Math.max(1, Math.ceil(r.total / PAGE_SIZE)),
		total: r.total,
		unread: r.unread ?? 0,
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
