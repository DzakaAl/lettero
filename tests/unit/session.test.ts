import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as s from '../../src/lib/server/session';

beforeEach(() => {
	s.setKeyForTest(Buffer.alloc(32, 7));
	s._clear();
});
afterEach(() => vi.useRealTimers());

describe('session', () => {
	it('sid is 43 chars base64url', () => {
		expect(s.createSession('a@x.id', 'pw', false)).toMatch(/^[A-Za-z0-9_-]{43}$/);
	});
	it('never stores plain password and decrypts back', () => {
		const sid = s.createSession('a@x.id', 'SuperSecret-123', false);
		expect(s._dump()).not.toContain('SuperSecret-123');
		expect(s.getSession(sid)!.password()).toBe('SuperSecret-123');
	});
	it('ends 2 hours after login even when the user stays active', () => {
		vi.useFakeTimers();
		const sid = s.createSession('a@x.id', 'p', false);
		const created = s.getSession(sid)!.created;
		expect(s.getSession(sid)!.expiresAt).toBe(created + 2 * 3600_000);
		vi.advanceTimersByTime(3600_000);
		expect(s.getSession(sid)).not.toBeNull();
		vi.advanceTimersByTime(3600_000 - 1);
		expect(s.getSession(sid)).not.toBeNull();
		vi.advanceTimersByTime(2);
		expect(s.getSession(sid)).toBeNull();
	});
	it('destroySessionsFor removes all of one user', () => {
		const a = s.createSession('a@x.id', 'p', false);
		const b = s.createSession('a@x.id', 'p', false);
		const c = s.createSession('c@x.id', 'p', false);
		s.destroySessionsFor('a@x.id');
		expect(s.getSession(a)).toBeNull();
		expect(s.getSession(b)).toBeNull();
		expect(s.getSession(c)).not.toBeNull();
	});
	it('destroySessionsFor can keep one sid', () => {
		const a = s.createSession('a@x.id', 'p', false);
		const b = s.createSession('a@x.id', 'p', false);
		s.destroySessionsFor('a@x.id', a);
		expect(s.getSession(a)).not.toBeNull();
		expect(s.getSession(b)).toBeNull();
	});
});
