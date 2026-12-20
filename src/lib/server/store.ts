import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { getConfig } from './config';

/**
 * Tiny JSON file store for the app's own state (must-change flags, forward settings, notes).
 * Writes are serialised in-process and atomic (temp file + rename), so concurrent actions never
 * interleave or leave a half-written file. The app runs as a single process.
 */
let dirOverride: string | null = null;
export function setStoreDirForTest(d: string | null) {
	dirOverride = d;
}
const dir = () => dirOverride ?? getConfig().dataDir ?? '.data';

export function createStore<T extends Record<string, unknown>>(name: string) {
	let chain: Promise<unknown> = Promise.resolve();
	const file = () => join(dir(), name);

	async function read(): Promise<T> {
		try {
			const v = JSON.parse(await readFile(file(), 'utf8'));
			return v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : ({} as T);
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {} as T;
			// A corrupt file must not silently reset flags: surface it.
			throw e;
		}
	}

	function update(fn: (d: T) => void): Promise<void> {
		const run = async () => {
			const d = await read();
			fn(d);
			await mkdir(dir(), { recursive: true });
			const tmp = `${file()}.${randomBytes(4).toString('hex')}.tmp`;
			await writeFile(tmp, JSON.stringify(d), { mode: 0o600 });
			await rename(tmp, file());
		};
		const p = chain.then(run, run);
		chain = p.catch(() => {});
		return p;
	}

	return { read, update };
}

/** emails whose owner must choose a new password before using the web app */
export const mustChangeStore = createStore<Record<string, true>>('must-change.json');
export type ForwardMeta = { on: boolean; to: string[]; keep: boolean };
export const forwardStore = createStore<Record<string, ForwardMeta>>('forwards.json');
/** admin notes per account (the backend has no comment field) */
export const commentStore = createStore<Record<string, string>>('comments.json');
/** Label = IMAP folder plus a filter rule. `from` holds addresses or `@domain`, `subject` holds words; any match files the mail. */
export type LabelMeta = { name: string; from: string[]; subject: string[] };
export const labelStore = createStore<Record<string, LabelMeta[]>>('labels.json');
