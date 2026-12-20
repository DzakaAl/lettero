import https from 'node:https';
import { getConfig } from './config';

export class MailuUnavailable extends Error {}

export type MailuUser = {
	email: string;
	displayed_name: string;
	comment?: string;
	global_admin: boolean;
	enabled: boolean;
	enable_imap: boolean;
	enable_pop?: boolean;
	change_pw_next_login?: boolean;
	quota_bytes: number;
	quota_bytes_used: number;
	forward_enabled?: boolean;
	forward_destination?: string[];
	forward_keep?: boolean;
	reply_enabled?: boolean;
	reply_subject?: string | null;
	reply_body?: string | null;
	reply_startdate?: string | null;
	reply_enddate?: string | null;
	spam_enabled?: boolean;
	spam_mark_as_read?: boolean;
	spam_threshold?: number;
};

export type MailuAlias = { email: string; destination: string[]; comment?: string; wildcard?: boolean };

type Res = { status: number; body: unknown };

let testRequest: ((method: string, path: string, body?: unknown) => Promise<Res>) | null = null;
export function setMailuRequestForTest(f: typeof testRequest) {
	testRequest = f;
}

function request(method: string, path: string, body?: unknown): Promise<Res> {
	if (testRequest) return testRequest(method, path, body);
	const { mailu } = getConfig();
	if (!mailu) throw new MailuUnavailable('Mailu belum dikonfigurasi');
	const u = new URL(mailu.url.replace(/\/$/, '') + path);
	const data = body === undefined ? undefined : JSON.stringify(body);
	return new Promise((resolve, reject) => {
		const req = https.request(
			{
				method,
				hostname: u.hostname,
				port: u.port,
				path: u.pathname + u.search,
				servername: mailu.host,
				timeout: 8000,
				headers: {
					Host: mailu.host,
					Authorization: `Bearer ${mailu.token}`,
					Accept: 'application/json',
					...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {})
				}
			},
			(res) => {
				const chunks: Buffer[] = [];
				res.on('data', (c) => chunks.push(c));
				res.on('end', () => {
					const text = Buffer.concat(chunks).toString('utf8');
					let parsed: unknown = null;
					try {
						parsed = text ? JSON.parse(text) : null;
					} catch {
						parsed = null;
					}
					resolve({ status: res.statusCode ?? 0, body: parsed });
				});
			}
		);
		req.on('timeout', () => req.destroy(new Error('timeout')));
		req.on('error', () => reject(new MailuUnavailable('Mailu API tidak tersedia')));
		if (data) req.write(data);
		req.end();
	});
}

async function call(method: string, path: string, body?: unknown): Promise<Res> {
	const r = await request(method, path, body);
	if (r.status >= 500 || r.status === 401 || r.status === 403) throw new MailuUnavailable('Mailu API error');
	return r;
}

export async function getUser(email: string): Promise<MailuUser | null> {
	const r = await call('GET', `/user/${encodeURIComponent(email)}`);
	if (r.status === 404) return null;
	if (r.status !== 200 || !r.body) throw new MailuUnavailable('bad response');
	return r.body as MailuUser;
}

export async function listUsers(): Promise<MailuUser[]> {
	const { domain } = getConfig();
	const r = await call('GET', '/user');
	if (r.status !== 200 || !Array.isArray(r.body)) throw new MailuUnavailable('bad response');
	return (r.body as MailuUser[])
		.filter((u) => typeof u.email === 'string' && u.email.toLowerCase().endsWith(`@${domain}`))
		.sort((a, b) => a.email.localeCompare(b.email));
}

export async function createUser(i: { localpart: string; displayName: string; password: string; quotaGb: number; isAdmin?: boolean }): Promise<'ok' | 'exists'> {
	const { domain } = getConfig();
	const email = `${i.localpart}@${domain}`;
	const r = await call('POST', '/user', {
		email,
		raw_password: i.password,
		displayed_name: i.displayName,
		quota_bytes: Math.round(i.quotaGb * 1024 ** 3),
		enabled: true,
		global_admin: i.isAdmin === true,
		spam_threshold: 40
	});
	if (r.status === 409) return 'exists';
	if (r.status !== 200 && r.status !== 201) throw new MailuUnavailable('create failed');
	return 'ok';
}

export async function setPassword(email: string, password: string): Promise<void> {
	const r = await call('PATCH', `/user/${encodeURIComponent(email)}`, { raw_password: password });
	if (r.status !== 200) throw new MailuUnavailable('patch failed');
}

/** "Nonaktif" = Mailu enabled=false (login refused). Whether delivery continues is verified on the live server (plan Task 9). */
export async function setActive(email: string, active: boolean, newPassword?: string): Promise<void> {
	const body: Record<string, unknown> = { enabled: active };
	if (active && newPassword) body.raw_password = newPassword;
	const r = await call('PATCH', `/user/${encodeURIComponent(email)}`, body);
	if (r.status !== 200) throw new MailuUnavailable('patch failed');
}

const USER_PATCH_FIELDS = new Set([
	'displayed_name', 'comment', 'quota_bytes', 'enabled', 'change_pw_next_login', 'enable_imap', 'enable_pop',
	'forward_enabled', 'forward_destination', 'forward_keep', 'reply_enabled', 'reply_subject', 'reply_body',
	'reply_startdate', 'reply_enddate', 'spam_enabled', 'spam_mark_as_read', 'spam_threshold', 'raw_password', 'global_admin'
]);

/** PATCH only known, non-privileged fields (never global_admin, never the hash). */
export async function updateUser(email: string, patch: Record<string, unknown>): Promise<void> {
	const body: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(patch)) if (USER_PATCH_FIELDS.has(k) && v !== undefined) body[k] = v;
	const r = await call('PATCH', `/user/${encodeURIComponent(email)}`, body);
	if (r.status !== 200) throw new MailuUnavailable('patch failed');
}

export async function listAliases(): Promise<MailuAlias[]> {
	const { domain } = getConfig();
	const r = await call('GET', '/alias');
	if (r.status !== 200 || !Array.isArray(r.body)) throw new MailuUnavailable('bad response');
	return (r.body as MailuAlias[]).filter((a) => a.email?.toLowerCase().endsWith(`@${domain}`)).sort((a, b) => a.email.localeCompare(b.email));
}

export async function getAlias(email: string): Promise<MailuAlias | null> {
	const r = await call('GET', `/alias/${encodeURIComponent(email)}`);
	if (r.status === 404) return null;
	if (r.status !== 200 || !r.body) throw new MailuUnavailable('bad response');
	return r.body as MailuAlias;
}

export async function createAlias(a: { email: string; destination: string[]; comment: string }): Promise<'ok' | 'exists'> {
	const r = await call('POST', '/alias', { ...a, wildcard: false });
	if (r.status === 409) return 'exists';
	if (r.status !== 200 && r.status !== 201) throw new MailuUnavailable('create failed');
	return 'ok';
}

export async function updateAlias(email: string, a: { destination: string[]; comment: string }): Promise<void> {
	const r = await call('PATCH', `/alias/${encodeURIComponent(email)}`, { ...a, wildcard: false });
	if (r.status !== 200) throw new MailuUnavailable('patch failed');
}

export async function deleteUser(email: string): Promise<void> {
	const r = await call('DELETE', `/user/${encodeURIComponent(email)}`);
	if (r.status !== 200 && r.status !== 204 && r.status !== 404) throw new MailuUnavailable('delete failed');
}

export async function deleteAlias(email: string): Promise<void> {
	const r = await call('DELETE', `/alias/${encodeURIComponent(email)}`);
	if (r.status !== 200 && r.status !== 204) throw new MailuUnavailable('delete failed');
}
