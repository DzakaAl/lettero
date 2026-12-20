import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { getConfig } from './config';

/** Sessions end 2 hours after login, whatever the activity (user request 2026-12-20). */
export const SESSION_MS = 2 * 60 * 60 * 1000;

type Rec = { email: string; isAdmin: boolean; mustChange: boolean; created: number; iv: Buffer; tag: Buffer; box: Buffer; last: number };
const sessions = new Map<string, Rec>();
let testKey: Buffer | null = null;
export function setKeyForTest(k: Buffer | null) {
	testKey = k;
}
const key = () => testKey ?? getConfig().sessionKey;

export function createSession(email: string, password: string, isAdmin: boolean, mustChange = false): string {
	const sid = randomBytes(32).toString('base64url');
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', key(), iv);
	const box = Buffer.concat([c.update(password, 'utf8'), c.final()]);
	sessions.set(sid, { email, isAdmin, mustChange, created: Date.now(), iv, tag: c.getAuthTag(), box, last: Date.now() });
	return sid;
}

export function getSession(sid: string) {
	const r = sessions.get(sid);
	if (!r) return null;
	if (Date.now() - r.created > SESSION_MS) {
		sessions.delete(sid);
		return null;
	}
	const previous = r.last;
	r.last = Date.now();
	return {
		email: r.email,
		isAdmin: r.isAdmin,
		mustChange: r.mustChange,
		created: r.created,
		expiresAt: r.created + SESSION_MS,
		previous,
		password(): string {
			const d = createDecipheriv('aes-256-gcm', key(), r.iv);
			d.setAuthTag(r.tag);
			return Buffer.concat([d.update(r.box), d.final()]).toString('utf8');
		}
	};
}

export function setSessionPassword(sid: string, password: string) {
	const r = sessions.get(sid);
	if (!r) return;
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', key(), iv);
	r.box = Buffer.concat([c.update(password, 'utf8'), c.final()]);
	r.iv = iv;
	r.tag = c.getAuthTag();
}

export function setMustChange(sid: string, v: boolean) {
	const r = sessions.get(sid);
	if (r) r.mustChange = v;
}

export function destroySession(sid: string) {
	sessions.delete(sid);
}

export function destroySessionsFor(email: string, exceptSid?: string) {
	for (const [sid, r] of sessions) if (r.email === email && sid !== exceptSid) sessions.delete(sid);
}

/** test helper */
export function _dump(): string {
	return JSON.stringify([...sessions.entries()].map(([k, v]) => [k, v.email, v.box.toString('hex')]));
}
export function _clear() {
	sessions.clear();
}

const sweep = setInterval(() => {
	const now = Date.now();
	for (const [sid, r] of sessions) if (now - r.created > SESSION_MS) sessions.delete(sid);
}, 10 * 60 * 1000);
sweep.unref();
