import { describe, it, expect, beforeEach } from 'vitest';
import * as sess from '../../src/lib/server/session';
import { handle } from '../../src/hooks.server';

beforeEach(() => { sess.setKeyForTest(Buffer.alloc(32, 9)); sess._clear(); });

const run = async (sid: string | null, path: string, routeId: string | null = path) => {
	const event = { cookies: { get: () => sid, delete: () => {} }, url: new URL('http://x' + path), route: { id: routeId }, locals: {} } as never;
	try {
		const res = await handle({ event, resolve: async () => new Response('ok') } as never);
		return res.status;
	} catch (e) {
		return `${(e as { status: number }).status} ${(e as { location: string }).location}`;
	}
};

describe('handle', () => {
	it('anonymous: known route -> login, unknown route -> 404 page, /login open', async () => {
		expect(await run(null, '/inbox')).toBe('303 /login');
		expect(await run(null, '/webmail', null)).toBe(200);
		expect(await run(null, '/login')).toBe(200);
	});
	it('change_pw_next_login user is locked to /pengaturan and /logout', async () => {
		const sid = sess.createSession('a@example.com', 'p', false, true);
		expect(await run(sid, '/inbox')).toBe('303 /pengaturan?wajib=1');
		expect(await run(sid, '/tulis')).toBe('303 /pengaturan?wajib=1');
		expect(await run(sid, '/pengaturan')).toBe(200);
		expect(await run(sid, '/logout')).toBe(200);
	});
	it('normal user passes', async () => {
		expect(await run(sess.createSession('a@example.com', 'p', false), '/inbox')).toBe(200);
	});
});
