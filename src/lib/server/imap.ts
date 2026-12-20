import { ImapFlow } from 'imapflow';
import { Readable } from 'node:stream';
import { getConfig } from './config';
import { parseMessage, htmlToText } from './parse';
import { simpleParser } from 'mailparser';

export type FolderKey = 'inbox' | 'terkirim' | 'draf' | 'spam' | 'sampah';
export const FOLDERS: Record<FolderKey, { imap: string; label: string }> = {
	inbox: { imap: 'INBOX', label: 'Kotak Masuk' },
	terkirim: { imap: 'Sent', label: 'Terkirim' },
	draf: { imap: 'Drafts', label: 'Draf' },
	spam: { imap: 'Junk', label: 'Spam' },
	sampah: { imap: 'Trash', label: 'Sampah' }
};
const SPECIAL_USE: Record<FolderKey, string | null> = { inbox: null, terkirim: '\\Sent', draf: '\\Drafts', spam: '\\Junk', sampah: '\\Trash' };
const pathCache = new WeakMap<ImapFlow, Promise<Record<FolderKey, string>>>();

/**
 * Real mailbox path for a folder key, resolved once per connection. A mailbox the server flags with the matching
 * special-use attribute wins (Stalwart calls them "Sent Items", "Deleted Items", "Junk Mail"); otherwise the
 * conventional name (Mailu/Dovecot: Sent, Drafts, Junk, Trash).
 */
function pathOf(c: ImapFlow, key: FolderKey): Promise<string> {
	let p = pathCache.get(c);
	if (!p) {
		p = c.list().then((boxes) => {
			const out = {} as Record<FolderKey, string>;
			for (const k of Object.keys(FOLDERS) as FolderKey[]) {
				const want = SPECIAL_USE[k];
				out[k] = (want && boxes.find((x) => x.specialUse === want)?.path) || FOLDERS[k].imap;
			}
			return out;
		});
		pathCache.set(c, p);
	}
	return p.then((m) => m[key]);
}

export const FOLDER_KEYS = Object.keys(FOLDERS) as FolderKey[];
/** A fixed folder, or a user label (an IMAP mailbox with the label's name). */
export type Box = FolderKey | { label: string };
const boxPath = (c: ImapFlow, b: Box): Promise<string> => (typeof b === 'string' ? pathOf(c, b) : Promise.resolve(b.label));
export const PAGE_SIZE = 50;

export type Creds = { email: string; password: string };
export type ViewKey = FolderKey | 'berbintang';
export type ListItem = {
	folder: string;
	flagged: boolean;
	uid: number;
	from: string;
	subject: string;
	snippet: string;
	date: Date;
	seen: boolean;
	hasAttachment: boolean;
	attachNames: string[];
};

export type Endpoint = { imap: { host: string; port: number }; smtp: { host: string; port: number }; insecureTls: boolean };
let testEndpoint: Endpoint | null = null;
export function setTestEndpoint(e: Endpoint | null) {
	testEndpoint = e;
}
export function endpoint(): Endpoint {
	if (testEndpoint) return testEndpoint;
	const c = getConfig();
	// Self-signed TLS is only ever accepted outside production (local GreenMail runs).
	return { imap: c.imap, smtp: c.smtp, insecureTls: process.env.NODE_ENV !== 'production' && process.env.DEV_INSECURE_TLS === '1' };
}

function newClient(creds: Creds) {
	const ep = endpoint();
	return new ImapFlow({
		host: ep.imap.host,
		port: ep.imap.port,
		secure: true,
		auth: { user: creds.email, pass: creds.password },
		logger: false,
		tls: { rejectUnauthorized: !ep.insecureTls }
	});
}

export async function withClient<T>(creds: Creds, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
	const client = newClient(creds);
	client.on('error', () => {});
	await client.connect();
	try {
		return await fn(client);
	} finally {
		try {
			await client.logout();
		} catch {
			client.close();
		}
	}
}

export async function verifyLogin(email: string, password: string): Promise<boolean> {
	try {
		await withClient({ email, password }, async () => true);
		return true;
	} catch (e) {
		const x = e as { authenticationFailed?: boolean };
		if (x?.authenticationFailed) return false;
		throw e;
	}
}

async function ensureFolder(c: ImapFlow, path: string) {
	try {
		await c.mailboxCreate(path);
	} catch {
		/* exists */
	}
}

export async function ensureFolders(creds: Creds) {
	await withClient(creds, async (c) => {
		const have = new Set((await c.list()).map((m) => m.path));
		for (const k of FOLDER_KEYS) {
			if (!have.has(await pathOf(c, k))) {
				await ensureFolder(c, await pathOf(c, k));
				try {
					await c.mailboxSubscribe(await pathOf(c, k));
				} catch {
					/* ignore */
				}
			}
		}
	});
}

async function unreadCounts(c: ImapFlow): Promise<Record<FolderKey, number>> {
	const out = {} as Record<FolderKey, number>;
	for (const k of FOLDER_KEYS) {
		try {
			const s = await c.status(await pathOf(c, k), { unseen: true });
			out[k] = s.unseen ?? 0;
		} catch {
			out[k] = 0;
		}
	}
	return out;
}

async function searchUids(c: ImapFlow, q: string | undefined): Promise<number[]> {
	if (!q) return ((await c.search({ all: true }, { uid: true })) || []) as number[];
	const set = new Set<number>();
	for (const crit of [{ subject: q }, { from: q }, { body: q }]) {
		for (const u of ((await c.search(crit, { uid: true })) || []) as number[]) set.add(u);
	}
	return [...set];
}

async function fetchItems(c: ImapFlow, folder: string, uids: number[]): Promise<ListItem[]> {
	const items: ListItem[] = [];
	if (!uids.length) return items;
	for await (const m of c.fetch(uids, { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true, source: { start: 0, maxLength: 6000 } }, { uid: true })) {
		let snippet = '';
		try {
			const p = await simpleParser(m.source ?? Buffer.alloc(0));
			snippet = (p.text?.trim() ? p.text : typeof p.html === 'string' ? htmlToText(p.html) : '').replace(/\s+/g, ' ').slice(0, 120);
		} catch {
			/* ignore */
		}
		const f = m.envelope?.from?.[0];
		items.push({
			folder,
			flagged: m.flags?.has('\\Flagged') ?? false,
			uid: m.uid,
			from: f?.name || f?.address?.split('@')[0] || '(tanpa pengirim)',
			subject: m.envelope?.subject?.trim() || '(tanpa subjek)',
			snippet,
			date: new Date(m.internalDate ?? m.envelope?.date ?? 0),
			seen: m.flags?.has('\\Seen') ?? false,
			hasAttachment: hasAtt(m.bodyStructure),
			attachNames: attNames(m.bodyStructure).slice(0, 3)
		});
	}
	return items;
}

export async function listMessages(creds: Creds, folder: Box, page: number, query?: string) {
	return withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await boxPath(c, folder));
		try {
			const uids = (await searchUids(c, query?.trim() || undefined)).sort((a, b) => b - a);
			const total = uids.length;
			const items = await fetchItems(c, typeof folder === 'string' ? folder : 'label', uids.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));
			items.sort((a, b) => b.uid - a.uid);
			return { items, total, unreadCounts: await unreadCounts(c), unread: typeof folder === 'string' ? undefined : await labelUnread(c, folder.label) };
		} finally {
			lock.release();
		}
	});
}

const STAR_FOLDERS: FolderKey[] = ['inbox', 'terkirim'];

/** "Berbintang": messages with \\Flagged in Kotak Masuk and Terkirim, newest first. */
export async function listStarred(creds: Creds, page: number, query?: string) {
	return withClient(creds, async (c) => {
		const all: ListItem[] = [];
		for (const f of STAR_FOLDERS) {
			const lock = await c.getMailboxLock(await pathOf(c, f));
			try {
				let uids = ((await c.search({ flagged: true }, { uid: true })) || []) as number[];
				if (query?.trim()) {
					const hit = new Set(await searchUids(c, query.trim()));
					uids = uids.filter((u) => hit.has(u));
				}
				all.push(...(await fetchItems(c, f, uids.sort((a, b) => b - a).slice(0, 300))));
			} finally {
				lock.release();
			}
		}
		all.sort((a, b) => b.date.getTime() - a.date.getTime());
		return { items: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: all.length, unreadCounts: await unreadCounts(c) };
	});
}

export async function setFlagged(creds: Creds, folder: Box, uids: number[], flagged: boolean) {
	if (!uids.length) return;
	await withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await boxPath(c, folder));
		try {
			if (flagged) await c.messageFlagsAdd(uids, ['\\Flagged'], { uid: true });
			else await c.messageFlagsRemove(uids, ['\\Flagged'], { uid: true });
		} finally {
			lock.release();
		}
	});
}

async function unreadCountsSafe(c: ImapFlow, lock: { release: () => void }) {
	// STATUS on other mailboxes works while one is selected.
	void lock;
	return unreadCounts(c);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hasAtt(n: any): boolean {
	if (!n) return false;
	if (n.disposition === 'attachment') return true;
	return (n.childNodes ?? []).some(hasAtt);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function attNames(n: any, out: string[] = []): string[] {
	if (!n) return out;
	if (n.disposition === 'attachment') {
		const name = n.dispositionParameters?.filename ?? n.parameters?.name;
		out.push(typeof name === 'string' && name ? name : 'lampiran');
	}
	for (const c of n.childNodes ?? []) attNames(c, out);
	return out;
}

export async function getUnreadCounts(creds: Creds) {
	return withClient(creds, unreadCounts);
}

export async function getRaw(creds: Creds, folder: Box, uid: number): Promise<Buffer> {
	return withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await boxPath(c, folder));
		try {
			const m = await c.fetchOne(String(uid), { source: true }, { uid: true });
			if (!m || !m.source) throw new Error('NOT_FOUND');
			return m.source;
		} finally {
			lock.release();
		}
	});
}

export type StructAttachment = { part: string; filename: string; size: number; contentType: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function attachmentsFromStructure(root: any): StructAttachment[] {
	const out: StructAttachment[] = [];
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const walk = (n: any, isRoot: boolean) => {
		if (!n) return;
		if (n.childNodes?.length) {
			for (const ch of n.childNodes) walk(ch, false);
			return;
		}
		const type = String(n.type ?? '').toLowerCase();
		const filename = n.dispositionParameters?.filename ?? n.parameters?.name;
		const isAtt = n.disposition === 'attachment' || (!!filename && !n.id && n.disposition !== 'inline');
		if (type === 'message/rfc822' && !filename && n.disposition !== 'attachment') return;
		if (!isAtt) return;
		out.push({ part: n.part ?? (isRoot ? '1' : ''), filename: filename ? String(filename) : 'lampiran', size: Number(n.size ?? 0), contentType: type || 'application/octet-stream' });
	};
	walk(root, true);
	return out.filter((a) => a.part);
}

export async function getMessage(creds: Creds, folder: Box, uid: number, showImages: boolean) {
	const { raw, seen, flagged, structure } = await withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await boxPath(c, folder));
		try {
			const m = await c.fetchOne(String(uid), { source: true, flags: true, bodyStructure: true }, { uid: true });
			if (!m || !m.source) throw new Error('NOT_FOUND');
			return { raw: m.source, seen: m.flags?.has('\\Seen') ?? false, flagged: m.flags?.has('\\Flagged') ?? false, structure: m.bodyStructure };
		} finally {
			lock.release();
		}
	});
	const msg = await parseMessage(raw, uid, { showImages });
	const atts = attachmentsFromStructure(structure);
	return { ...msg, attachments: atts, seen, flagged };
}

/** Streams one attachment straight from IMAP (no whole-message buffering). The connection closes when the stream ends. */
export async function getPart(creds: Creds, folder: Box, uid: number, part: string) {
	const client = newClient(creds);
	client.on('error', () => {});
	await client.connect();
	let lock: { release: () => void } | null = null;
	let closed = false;
	const cleanup = async () => {
		if (closed) return;
		closed = true;
		try {
			lock?.release();
		} catch {
			/* ignore */
		}
		try {
			await client.logout();
		} catch {
			client.close();
		}
	};
	try {
		lock = await client.getMailboxLock(await boxPath(client, folder));
		const m = await client.fetchOne(String(uid), { bodyStructure: true }, { uid: true });
		const att = m ? attachmentsFromStructure(m.bodyStructure).find((a) => a.part === part) : undefined;
		if (!att) throw new Error('NOT_FOUND');
		const dl = await client.download(String(uid), part, { uid: true });
		if (!dl?.content) throw new Error('NOT_FOUND');
		dl.content.on('end', cleanup).on('close', cleanup).on('error', cleanup);
		return { stream: dl.content as Readable, filename: att.filename, contentType: att.contentType };
	} catch (e) {
		await cleanup();
		throw e;
	}
}

export async function setSeen(creds: Creds, folder: Box, uids: number[], seen: boolean) {
	if (!uids.length) return;
	await withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await boxPath(c, folder));
		try {
			if (seen) await c.messageFlagsAdd(uids, ['\\Seen'], { uid: true });
			else await c.messageFlagsRemove(uids, ['\\Seen'], { uid: true });
		} finally {
			lock.release();
		}
	});
}

export async function moveTo(creds: Creds, from: Box, uids: number[], to: Box) {
	if (!uids.length) return;
	await withClient(creds, async (c) => {
		await ensureFolder(c, await boxPath(c, to));
		const lock = await c.getMailboxLock(await boxPath(c, from));
		try {
			await c.messageMove(uids, await boxPath(c, to), { uid: true });
		} finally {
			lock.release();
		}
	});
}

export async function deleteForever(creds: Creds, folder: FolderKey, uids: number[]) {
	if (folder !== 'sampah') throw new Error('Hanya bisa menghapus permanen dari Sampah');
	if (!uids.length) return;
	await withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await pathOf(c, 'sampah'));
		try {
			await c.messageDelete(uids, { uid: true });
		} finally {
			lock.release();
		}
	});
}

export async function saveDraft(creds: Creds, raw: Buffer, replaceUid?: number): Promise<number> {
	return withClient(creds, async (c) => {
		await ensureFolder(c, await pathOf(c, 'draf'));
		const r = await c.append(await pathOf(c, 'draf'), raw, ['\\Draft', '\\Seen']);
		if (replaceUid) {
			const lock = await c.getMailboxLock(await pathOf(c, 'draf'));
			try {
				await c.messageDelete([replaceUid], { uid: true });
			} finally {
				lock.release();
			}
		}
		return r ? Number(r.uid) : 0;
	});
}

export async function appendSent(creds: Creds, raw: Buffer) {
	await withClient(creds, async (c) => {
		await ensureFolder(c, await pathOf(c, 'terkirim'));
		await c.append(await pathOf(c, 'terkirim'), raw, ['\\Seen']);
	});
}

export async function deleteDraft(creds: Creds, uid: number) {
	await withClient(creds, async (c) => {
		const lock = await c.getMailboxLock(await pathOf(c, 'draf'));
		try {
			await c.messageDelete([uid], { uid: true });
		} finally {
			lock.release();
		}
	});
}

// ---- labels (user folders) ----------------------------------------------------

async function labelUnread(c: ImapFlow, name: string): Promise<number> {
	try {
		return (await c.status(name, { unseen: true })).unseen ?? 0;
	} catch {
		return 0;
	}
}

/** Unread count per label name; a missing mailbox counts as 0. */
export async function getLabelCounts(creds: Creds, names: string[]): Promise<Record<string, number>> {
	if (!names.length) return {};
	return withClient(creds, async (c) => {
		const out: Record<string, number> = {};
		for (const n of names) out[n] = await labelUnread(c, n);
		return out;
	});
}

/** All mailbox paths of the account, to refuse a label whose folder name is already taken. */
export async function listMailboxPaths(creds: Creds): Promise<string[]> {
	return withClient(creds, async (c) => (await c.list()).map((m) => m.path));
}

export async function createLabelMailbox(creds: Creds, name: string): Promise<void> {
	await withClient(creds, async (c) => {
		await c.mailboxCreate(name);
		try {
			await c.mailboxSubscribe(name);
		} catch {
			/* ignore */
		}
	});
}

export async function renameLabelMailbox(creds: Creds, from: string, to: string): Promise<void> {
	await withClient(creds, async (c) => {
		await c.mailboxRename(from, to);
	});
}

/** Deletes the label folder. With `moveBack` its mail goes to Kotak Masuk first; otherwise it is deleted with the folder. */
export async function deleteLabelMailbox(creds: Creds, name: string, moveBack: boolean): Promise<void> {
	await withClient(creds, async (c) => {
		const exists = (await c.list()).some((m) => m.path === name);
		if (!exists) return;
		if (moveBack) {
			const lock = await c.getMailboxLock(name);
			try {
				const uids = ((await c.search({ all: true }, { uid: true })) || []) as number[];
				if (uids.length) await c.messageMove(uids, 'INBOX', { uid: true });
			} finally {
				lock.release();
			}
		}
		await c.mailboxDelete(name);
	});
}

/** Moves mail already in Kotak Masuk that matches `test(from, subject)` into the label. Returns how many moved. */
export async function fileInboxInto(creds: Creds, name: string, test: (from: string, subject: string) => boolean): Promise<number> {
	return withClient(creds, async (c) => {
		const lock = await c.getMailboxLock('INBOX');
		try {
			const uids = ((await c.search({ all: true }, { uid: true })) || []) as number[];
			const hit: number[] = [];
			if (uids.length) {
				for await (const m of c.fetch(uids, { uid: true, envelope: true }, { uid: true })) {
					if (test(m.envelope?.from?.[0]?.address ?? '', m.envelope?.subject ?? '')) hit.push(m.uid);
				}
			}
			if (hit.length) await c.messageMove(hit, name, { uid: true });
			return hit.length;
		} finally {
			lock.release();
		}
	});
}
