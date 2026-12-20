import { describe, it, expect, beforeEach, vi } from 'vitest';
import { attemptLogin, normalizeEmail, clientIp, TOO_MANY, BAD_LOGIN, type LoginDeps } from '../../src/lib/server/auth';
import { limiter } from '../../src/lib/server/ratelimit';
import { MailuUnavailable } from '../../src/lib/server/mailu';
import { toUserMessage, isAuthError } from '../../src/lib/server/errors';

const D = 'example.com';
const deps = (o: Partial<LoginDeps> = {}): LoginDeps => ({
	verify: async (_e, p) => p === 'good',
	user: async () => ({ global_admin: false }),
	prepare: async () => {},
	create: () => 'sid123',
	...o
});
beforeEach(() => {
	for (const k of ['ip:1.1.1.1', 'ip:2.2.2.2', 'addr:a@example.com']) limiter.reset(k);
});

describe('login', () => {
	it('Stalwart drops the connection for a disabled account: shown as wrong login, not as "server down"', async () => {
		const down = async () => { throw new Error('Unexpected close'); };
		expect(await attemptLogin({ email: 'a', password: 'x', ip: '1.1.1.1' }, deps({ verify: down, user: async () => ({ global_admin: false, enabled: false }) }), D)).toEqual({ ok: false, error: BAD_LOGIN });
		const r = await attemptLogin({ email: 'a', password: 'x', ip: '1.1.1.1' }, deps({ verify: down, user: async () => ({ global_admin: false, enabled: true }) }), D);
		expect(r).toMatchObject({ ok: false, error: expect.stringContaining('tidak bisa dihubungi') });
		const r2 = await attemptLogin({ email: 'a', password: 'x', ip: '1.1.1.1' }, deps({ verify: down, user: async () => { throw new MailuUnavailable('x'); } }), D);
		expect(r2).toMatchObject({ ok: false, error: expect.stringContaining('tidak bisa dihubungi') });
	});
	it('wrong password -> error', async () => {
		expect(await attemptLogin({ email: 'a', password: 'bad', ip: '1.1.1.1' }, deps(), D)).toEqual({ ok: false, error: BAD_LOGIN });
	});
	it('6th attempt blocked, other IP fine', async () => {
		for (let i = 0; i < 5; i++) await attemptLogin({ email: `u${i}`, password: 'bad', ip: '1.1.1.1' }, deps(), D);
		expect(await attemptLogin({ email: 'a', password: 'good', ip: '1.1.1.1' }, deps(), D)).toEqual({ ok: false, error: TOO_MANY });
		expect((await attemptLogin({ email: 'a', password: 'good', ip: '2.2.2.2' }, deps(), D)).ok).toBe(true);
	});
	it('per-address limit 10/h across IPs', async () => {
		for (let i = 0; i < 10; i++) await attemptLogin({ email: 'a', password: 'bad', ip: `9.9.9.${i}` }, deps(), D);
		const r = await attemptLogin({ email: 'a', password: 'good', ip: '8.8.8.8' }, deps(), D);
		expect(r).toEqual({ ok: false, error: TOO_MANY });
	});
	it('success returns sid, appends domain, lowercases', async () => {
		const verify = vi.fn(async () => true);
		const r = await attemptLogin({ email: 'Budi', password: 'good', ip: '1.1.1.1' }, deps({ verify }), D);
		expect(r).toEqual({ ok: true, sid: 'sid123' });
		expect(verify).toHaveBeenCalledWith('budi@example.com', 'good');
	});
	it('other domains and spaces refused', async () => {
		expect(normalizeEmail('x@gmail.com', D)).toBeNull();
		expect(normalizeEmail('a b', D)).toBeNull();
		expect(normalizeEmail('A@EXAMPLE.COM', D)).toBe('a@example.com');
	});
	it('Mailu API down -> non-admin login still works', async () => {
		const create = vi.fn(() => 's');
		await attemptLogin({ email: 'a', password: 'good', ip: '1.1.1.1' }, deps({ user: async () => { throw new MailuUnavailable('x'); }, create }), D);
		expect(create).toHaveBeenCalledWith('a@example.com', 'good', false, false);
	});
	it('admin flag carried', async () => {
		const create = vi.fn(() => 's');
		await attemptLogin({ email: 'a', password: 'good', ip: '1.1.1.1' }, deps({ user: async () => ({ global_admin: true }), create }), D);
		expect(create).toHaveBeenCalledWith('a@example.com', 'good', true, false);
	});
	it('change_pw_next_login flag carried into the session', async () => {
		const create = vi.fn(() => 's');
		await attemptLogin({ email: 'a', password: 'good', ip: '1.1.1.1' }, deps({ user: async () => ({ global_admin: false, change_pw_next_login: true }), create }), D);
		expect(create).toHaveBeenCalledWith('a@example.com', 'good', false, true);
	});
	it('client ip: header only from loopback', () => {
		expect(clientIp('127.0.0.1', '5.5.5.5')).toBe('5.5.5.5');
		expect(clientIp('::ffff:127.0.0.1', '5.5.5.5')).toBe('5.5.5.5');
		expect(clientIp('6.6.6.6', '5.5.5.5')).toBe('6.6.6.6');
	});
	it('imap auth failure detected for session end', () => {
		expect(isAuthError({ authenticationFailed: true })).toBe(true);
		expect(isAuthError(new Error('x'))).toBe(false);
		expect(toUserMessage({ code: 'EAUTH' })).toBe(BAD_LOGIN);
	});
});

import { mailOp } from '../../src/lib/server/guard';
import * as sess from '../../src/lib/server/session';

describe('mailOp', () => {
	it('auth failure destroys session and redirects to /login?pesan=sesi', async () => {
		sess.setKeyForTest(Buffer.alloc(32, 3));
		const sid = sess.createSession('a@example.com', 'p', false);
		const deleted: string[] = [];
		const ev = { locals: { sid }, cookies: { delete: (n: string) => deleted.push(n) } } as never;
		await expect(mailOp(ev, async () => { throw { authenticationFailed: true }; })).rejects.toMatchObject({ status: 303, location: '/login?pesan=sesi' });
		expect(sess.getSession(sid)).toBeNull();
		expect(deleted).toEqual(['dm_sid']);
	});
});
