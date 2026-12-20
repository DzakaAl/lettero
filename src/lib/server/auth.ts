import { limiter } from './ratelimit';
import { createSession } from './session';
import { getUser, MailuUnavailable, type MailuUser } from './backend';
import { verifyLogin, ensureFolders } from './imap';
import { getConfig } from './config';

export const SESSION_COOKIE = 'dm_sid';
export const TOO_MANY = 'Terlalu banyak percobaan. Coba lagi nanti.';
export const BAD_LOGIN = 'Email atau password salah';

export function normalizeEmail(input: string, domain: string): string | null {
	const v = input.trim().toLowerCase();
	if (!v || /\s/.test(v)) return null;
	const email = v.includes('@') ? v : `${v}@${domain}`;
	const [local, dom, ...rest] = email.split('@');
	if (!local || dom !== domain || rest.length) return null;
	if (!/^[a-z0-9._+-]+$/.test(local)) return null;
	return email;
}

export function clientIp(socketAddr: string, xRealIp: string | null): string {
	const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
	if (local.includes(socketAddr) && xRealIp && /^[0-9a-fA-F:.]{3,45}$/.test(xRealIp)) return xRealIp;
	return socketAddr;
}

export type LoginDeps = {
	verify: (e: string, p: string) => Promise<boolean>;
	user: (e: string) => Promise<Pick<MailuUser, 'global_admin' | 'change_pw_next_login'> & { enabled?: boolean } | null>;
	prepare: (e: string, p: string) => Promise<void>;
	create: (e: string, p: string, admin: boolean, must: boolean) => string;
};

const realDeps = (): LoginDeps => ({
	verify: verifyLogin,
	user: getUser,
	prepare: (email, password) => ensureFolders({ email, password }),
	create: createSession
});

export async function attemptLogin(
	input: { email: string; password: string; ip: string },
	deps: LoginDeps = realDeps(),
	domain = getConfig().domain
): Promise<{ ok: true; sid: string } | { ok: false; error: string }> {
	const email = normalizeEmail(input.email, domain);
	if (!email || !input.password) return { ok: false, error: BAD_LOGIN };
	const ipKey = `ip:${input.ip}`;
	const addrKey = `addr:${email}`;
	if (!limiter.check(ipKey, 5, 15 * 60_000) || !limiter.check(addrKey, 10, 3600_000))
		return { ok: false, error: TOO_MANY };
	let ok = false;
	try {
		ok = await deps.verify(email, input.password);
	} catch {
		// Stalwart drops the connection (no "NO") for an account whose sign-in is switched off. Tell that apart from an outage.
		let disabled = false;
		try {
			disabled = (await deps.user(email))?.enabled === false;
		} catch {
			disabled = false;
		}
		if (!disabled) return { ok: false, error: 'Server email sedang tidak bisa dihubungi. Coba lagi nanti.' };
	}
	if (!ok) {
		limiter.fail(ipKey);
		limiter.fail(addrKey);
		return { ok: false, error: BAD_LOGIN };
	}
	limiter.reset(addrKey);
	let isAdmin = false;
	let must = false;
	try {
		const u = await deps.user(email);
		isAdmin = u?.global_admin === true;
		must = u?.change_pw_next_login === true;
	} catch (e) {
		if (!(e instanceof MailuUnavailable)) isAdmin = false;
	}
	try {
		await deps.prepare(email, input.password);
	} catch {
		/* folders are created lazily on move too */
	}
	return { ok: true, sid: deps.create(email, input.password, isAdmin, must) };
}
