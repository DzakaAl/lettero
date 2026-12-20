import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore, setStoreDirForTest } from '../../src/lib/server/store';

let dir = '';
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'store-'));
	setStoreDirForTest(join(dir, 'not-yet-there'));
});
afterEach(async () => {
	setStoreDirForTest(null);
	await rm(dir, { recursive: true, force: true });
});

describe('json store', () => {
	it('missing file reads as empty; first write creates the directory', async () => {
		const s = createStore<Record<string, true>>('a.json');
		expect(await s.read()).toEqual({});
		await s.update((d) => { d.x = true; });
		expect(await s.read()).toEqual({ x: true });
	});
	it('serialises concurrent writers: nothing lost, no temp files left', async () => {
		const s = createStore<Record<string, number>>('b.json');
		await Promise.all(Array.from({ length: 40 }, (_, i) => s.update((d) => { d[`k${i}`] = i; })));
		expect(Object.keys(await s.read())).toHaveLength(40);
		expect((await readdir(join(dir, 'not-yet-there'))).filter((f) => f.endsWith('.tmp'))).toEqual([]);
	});
	it('a failing update does not block the next one', async () => {
		const s = createStore<Record<string, number>>('c.json');
		await expect(s.update(() => { throw new Error('boom'); })).rejects.toThrow('boom');
		await s.update((d) => { d.ok = 1; });
		expect(await s.read()).toEqual({ ok: 1 });
	});
	it('a corrupt file is reported, never silently reset', async () => {
		const s = createStore<Record<string, number>>('d.json');
		await s.update((d) => { d.a = 1; });
		await writeFile(join(dir, 'not-yet-there', 'd.json'), '{broken');
		await expect(s.read()).rejects.toThrow();
		await expect(s.update((d) => { d.b = 2; })).rejects.toThrow();
		expect(await readFile(join(dir, 'not-yet-there', 'd.json'), 'utf8')).toBe('{broken');
	});
});
