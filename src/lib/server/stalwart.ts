/**
 * Stalwart (v1.3) account backend. Same function signatures as mailu.ts so that backend.ts can switch.
 *
 * Stalwart's management API is JMAP: POST /jmap/ with the "urn:stalwart:jmap" capability and objects named x:Type.
 * Mapping to the Mailu-shaped types the UI already uses:
 *   enabled          -> permissions.disabledPermissions.authenticate (login refused, mail still delivered)
 *   enable_imap      -> permissions.disabledPermissions.imapAuthenticate
 *   global_admin     -> roles @type Admin
 *   displayed_name   -> Account.description
 *   quota_bytes      -> quotas.maxDiskQuota
 *   alias            -> x:MailingList (name, recipients); Stalwart account aliases only reach one mailbox
 *   reply_*          -> standard JMAP VacationResponse, written by the admin account on behalf of the user
 *   forward_*, labels -> standard JMAP SieveScript "lettero-forward" (one active script per account: forward and label rules are combined;
 *                        the settings themselves live in forwards.json and labels.json)
 *   change_pw_next_login, comment -> app-side stores (Stalwart has neither)
 * Spam settings are global in Stalwart: see getSpamGlobal/setSpamGlobal.
 */
import { getConfig } from './config';
import { UserError } from './errors';
import { MailuUnavailable, type MailuUser, type MailuAlias } from './mailu';
import { mustChangeStore, forwardStore, commentStore, labelStore, type ForwardMeta, type LabelMeta } from './store';
import { labelSieve } from './label-rules';

type Res = { status: number; body: unknown };
type Req = { method: string; path: string; contentType?: string; body?: string };

let testRequest: ((r: Req) => Promise<Res>) | null = null;
export function setStalwartRequestForTest(f: typeof testRequest) {
	testRequest = f;
	resetCache();
}

let accountIdCache: string | null = null;
let domainIdCache: { name: string; id: string } | null = null;
function resetCache() {
	accountIdCache = null;
	domainIdCache = null;
}

async function http(r: Req): Promise<Res> {
	if (testRequest) return testRequest(r);
	const { stalwart } = getConfig();
	if (!stalwart) throw new MailuUnavailable('Stalwart belum dikonfigurasi');
	try {
		const res = await fetch(stalwart.url.replace(/\/$/, '') + r.path, {
			method: r.method,
			headers: {
				Authorization: 'Basic ' + Buffer.from(`${stalwart.user}:${stalwart.secret}`).toString('base64'),
				Accept: 'application/json',
				...(r.body !== undefined ? { 'Content-Type': r.contentType ?? 'application/json' } : {})
			},
			body: r.body,
			signal: AbortSignal.timeout(8000)
		});
		const text = await res.text();
		let body: unknown = null;
		try {
			body = text ? JSON.parse(text) : null;
		} catch {
			body = null;
		}
		return { status: res.status, body };
	} catch {
		throw new MailuUnavailable('Stalwart API tidak tersedia');
	}
}

const USING = ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap', 'urn:ietf:params:jmap:sieve', 'urn:ietf:params:jmap:vacationresponse'];

type Call = [string, Record<string, unknown>];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

async function ownAccountId(): Promise<string> {
	if (accountIdCache) return accountIdCache;
	const r = await http({ method: 'GET', path: '/jmap/session' });
	if (r.status !== 200 || !r.body) throw new MailuUnavailable('Stalwart session error');
	const accounts = Object.keys((r.body as Any).accounts ?? {});
	if (!accounts.length) throw new MailuUnavailable('Stalwart session error');
	accountIdCache = accounts[0];
	return accountIdCache;
}

/** Run JMAP calls. Each call gets `accountId` of the admin unless it brings its own. Returns bodies in order. */
async function jmap(calls: Call[]): Promise<Any[]> {
	const me = await ownAccountId();
	const r = await http({
		method: 'POST',
		path: '/jmap/',
		body: JSON.stringify({ using: USING, methodCalls: calls.map(([m, a], i) => [m, { accountId: me, ...a }, `c${i}`]) })
	});
	if (r.status === 401 || r.status === 403 || r.status >= 500 || r.status === 0) {
		resetCache();
		throw new MailuUnavailable('Stalwart API error');
	}
	if (r.status !== 200 || !r.body) throw new MailuUnavailable('bad response');
	const out = (r.body as Any).methodResponses as [string, Any][];
	return out.map(([name, body]) => {
		if (name === 'error') return { error: body };
		return body;
	});
}
async function one(method: string, args: Record<string, unknown>): Promise<Any> {
	const [b] = await jmap([[method, args]]);
	if (b.error) throw new MailuUnavailable(`${method}: ${b.error.type ?? 'error'}`);
	return b;
}
const failed = (res: Any, key: 'notCreated' | 'notUpdated' | 'notDestroyed') => (res[key] && Object.keys(res[key]).length ? (Object.values(res[key])[0] as Any) : null);
const duplicate = (f: Any) => f?.type === 'alreadyExists' || f?.type === 'primaryKeyViolation';
/** Stalwart refuses guessable passwords (zxcvbn). Tell the admin/user instead of pretending the server is down. */
function weakPassword(f: Any) {
	if (f?.type === 'invalidProperties' && (f.properties ?? []).some((p: string) => p.includes('secret') || p.includes('credentials')))
		throw new UserError('Password terlalu mudah ditebak. Pakai kombinasi kata yang lebih unik.');
}

async function domainId(): Promise<string> {
	const { domain } = getConfig();
	if (domainIdCache?.name === domain) return domainIdCache.id;
	const r = await one('x:Domain/get', { ids: null });
	const d = (r.list as Any[]).find((x) => String(x.name).toLowerCase() === domain);
	if (!d) throw new MailuUnavailable('Domain belum ada di Stalwart');
	domainIdCache = { name: domain, id: d.id };
	return d.id;
}

type Acc = Any & { id: string };
async function accounts(): Promise<Acc[]> {
	const { domain, stalwart } = getConfig();
	const r = await one('x:Account/get', { ids: null });
	return (r.list as Acc[]).filter(
		(a) => a['@type'] === 'User' && typeof a.emailAddress === 'string' && a.emailAddress.toLowerCase().endsWith(`@${domain}`) && a.emailAddress.toLowerCase() !== stalwart?.user
	);
}

type Vac = { isEnabled?: boolean; fromDate?: string | null; toDate?: string | null; subject?: string | null; textBody?: string | null } | null;

/** Batch the per-user vacation reads: up to 16 calls per JMAP request. */
async function vacations(ids: string[]): Promise<Map<string, Vac>> {
	const out = new Map<string, Vac>();
	for (let i = 0; i < ids.length; i += 14) {
		const chunk = ids.slice(i, i + 14);
		const res = await jmap(chunk.map((id) => ['VacationResponse/get', { accountId: id, ids: null }] as Call));
		res.forEach((b, k) => out.set(chunk[k], b.error ? null : ((b.list as Any[])?.[0] ?? null)));
	}
	return out;
}

const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);

async function toUser(a: Acc, vac: Vac, fwd: ForwardMeta | undefined, must: boolean, comment: string): Promise<MailuUser> {
	const dis = a.permissions?.disabledPermissions ?? {};
	return {
		email: String(a.emailAddress).toLowerCase(),
		displayed_name: a.description ?? '',
		comment,
		global_admin: a.roles?.['@type'] === 'Admin',
		enabled: dis.authenticate !== true,
		enable_imap: dis.imapAuthenticate !== true,
		change_pw_next_login: must,
		quota_bytes: a.quotas?.maxDiskQuota ?? 0,
		quota_bytes_used: a.usedDiskQuota ?? 0,
		forward_enabled: fwd?.on === true,
		forward_destination: fwd?.to ?? [],
		forward_keep: fwd?.keep !== false,
		reply_enabled: vac?.isEnabled === true,
		reply_subject: vac?.subject ?? '',
		reply_body: vac?.textBody ?? '',
		reply_startdate: day(vac?.fromDate),
		reply_enddate: day(vac?.toDate)
	};
}

async function build(list: Acc[]): Promise<{ user: MailuUser; id: string }[]> {
	const [vac, fwd, must, comments] = await Promise.all([vacations(list.map((a) => a.id)), forwardStore.read(), mustChangeStore.read(), commentStore.read()]);
	return Promise.all(
		list.map(async (a) => {
			const e = String(a.emailAddress).toLowerCase();
			return { id: a.id, user: await toUser(a, vac.get(a.id) ?? null, fwd[e], must[e] === true, comments[e] ?? '') };
		})
	);
}

async function findAccount(email: string): Promise<Acc | null> {
	const e = email.toLowerCase();
	return (await accounts()).find((a) => String(a.emailAddress).toLowerCase() === e) ?? null;
}

export async function getUser(email: string): Promise<MailuUser | null> {
	const a = await findAccount(email);
	if (!a) return null;
	return (await build([a]))[0].user;
}

export async function listUsers(): Promise<MailuUser[]> {
	const list = await accounts();
	return (await build(list)).map((x) => x.user).sort((a, b) => a.email.localeCompare(b.email));
}

const credentials = (password: string) => ({ 0: { '@type': 'Password', secret: password } });

export async function createUser(i: { localpart: string; displayName: string; password: string; quotaGb: number; isAdmin?: boolean }): Promise<'ok' | 'exists'> {
	const { domain } = getConfig();
	if (await findAccount(`${i.localpart}@${domain}`)) return 'exists';
	const quota = Math.round(i.quotaGb * 1024 ** 3);
	const res = await one('x:Account/set', {
		create: {
			n: {
				'@type': 'User',
				name: i.localpart,
				domainId: await domainId(),
				description: i.displayName.trim() || null,
				credentials: credentials(i.password),
				roles: { '@type': i.isAdmin === true ? 'Admin' : 'User' },
				quotas: quota > 0 ? { maxDiskQuota: quota } : {}
			}
		}
	});
	const f = failed(res, 'notCreated');
	if (f) {
		if (duplicate(f)) return 'exists';
		weakPassword(f);
		throw new MailuUnavailable('create failed');
	}
	return 'ok';
}

async function accountOrThrow(email: string): Promise<Acc> {
	const a = await findAccount(email);
	if (!a) throw new MailuUnavailable('account not found');
	return a;
}

async function setAccount(id: string, patch: Record<string, unknown>) {
	const res = await one('x:Account/set', { update: { [id]: patch } });
	const f = failed(res, 'notUpdated');
	if (f) {
		weakPassword(f);
		throw new MailuUnavailable('patch failed');
	}
}

function permissionsWith(a: Acc, change: (dis: Record<string, true>) => void) {
	const cur = a.permissions ?? {};
	const dis: Record<string, true> = { ...(cur.disabledPermissions ?? {}) };
	change(dis);
	return { '@type': 'Merge', enabledPermissions: cur.enabledPermissions ?? {}, disabledPermissions: dis };
}

export async function setPassword(email: string, password: string): Promise<void> {
	await setAccount((await accountOrThrow(email)).id, { credentials: credentials(password) });
}

/** "Nonaktif" = Stalwart `authenticate` permission disabled: sign-in refused everywhere, mail keeps arriving. */
export async function setActive(email: string, active: boolean, newPassword?: string): Promise<void> {
	const a = await accountOrThrow(email);
	const patch: Record<string, unknown> = {
		permissions: permissionsWith(a, (d) => {
			if (active) delete d.authenticate;
			else d.authenticate = true;
		})
	};
	if (active && newPassword) patch.credentials = credentials(newPassword);
	await setAccount(a.id, patch);
}

/** Permanently removes the account and its mailbox, plus Lettero's own per-address metadata. */
export async function deleteUser(email: string): Promise<void> {
	const a = await findAccount(email);
	if (!a) return;
	const res = await one('x:Account/set', { destroy: [a.id] });
	if (failed(res, 'notDestroyed')) throw new MailuUnavailable('delete failed');
	const e = email.toLowerCase();
	for (const store of [mustChangeStore, commentStore, forwardStore, labelStore] as const) await store.update((d: Record<string, unknown>) => void delete d[e]);
}

const SCRIPT = 'lettero-forward';
const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * The one active script of an account. Spam (X-Spam-Status: Yes) is left alone: it is neither forwarded nor labelled, so it still goes to Junk.
 * Order inside: forward first (so a forwarded mail is still filed), then the labels, first match wins.
 * Without labels the output is exactly the old forward-only script.
 */
export function sieveScript(to: string[], keep: boolean, labels: LabelMeta[] = []): string {
	const lines = to.map((t, i) => `  redirect ${keep || i < to.length - 1 ? ':copy ' : ''}${q(t)};`);
	// With keep=false the last redirect is a plain one so the message is not also kept; spam falls through to the normal Junk delivery.
	if (!keep && to.length) lines[lines.length - 1] = `  redirect ${q(to[to.length - 1])};`;
	lines.push(...labelSieve(labels));
	return `require [${labels.length ? '"copy", "fileinto"' : '"copy"'}];\r\n# ${SCRIPT}\r\nif not header :contains "X-Spam-Status" "Yes" {\r\n${lines.join('\r\n')}\r\n}\r\n`;
}
export const forwardScript = (to: string[], keep: boolean) => sieveScript(to, keep);

async function applyScript(accountId: string, meta: ForwardMeta, labels: LabelMeta[]) {
	const scripts = ((await one('SieveScript/get', { accountId, ids: null })).list as Any[]) ?? [];
	const mine = scripts.find((s) => s.name === SCRIPT);
	const fwd = meta.on && meta.to.length > 0;
	if (!fwd && !labels.length) {
		if (mine) {
			// An active script cannot be destroyed: deactivate first, then destroy.
			await one('SieveScript/set', { accountId, onSuccessDeactivateScript: true });
			const res = await one('SieveScript/set', { accountId, destroy: [mine.id] });
			if (failed(res, 'notDestroyed')) throw new MailuUnavailable('forward off failed');
		}
		return;
	}
	const up = await http({ method: 'POST', path: `/jmap/upload/${accountId}/`, contentType: 'application/sieve', body: sieveScript(fwd ? meta.to : [], meta.keep, labels) });
	if (up.status !== 200 && up.status !== 201) throw new MailuUnavailable('upload failed');
	const blobId = (up.body as Any)?.blobId;
	if (!blobId) throw new MailuUnavailable('upload failed');
	const res = mine
		? await one('SieveScript/set', { accountId, update: { [mine.id]: { blobId } }, onSuccessActivateScript: mine.id })
		: await one('SieveScript/set', { accountId, create: { s: { name: SCRIPT, blobId } }, onSuccessActivateScript: '#s' });
	if (failed(res, 'notCreated') || failed(res, 'notUpdated')) throw new MailuUnavailable('forward failed');
}

/** The user's labels (app store). Same order as in the script. */
export async function getLabels(email: string): Promise<LabelMeta[]> {
	return (await labelStore.read())[email.toLowerCase()] ?? [];
}

/** Replace all labels of one account: rewrites the script first, stores the labels only when Stalwart accepted it. Safe to repeat. */
export async function setLabels(email: string, labels: LabelMeta[]): Promise<void> {
	const e = email.toLowerCase();
	const a = await accountOrThrow(e);
	const fwd = (await forwardStore.read())[e] ?? { on: false, to: [], keep: true };
	await applyScript(a.id, fwd, labels);
	await labelStore.update((d) => {
		if (labels.length) d[e] = labels;
		else delete d[e];
	});
}

async function applyVacation(accountId: string, v: { enabled: boolean; subject: string; body: string; start: string | null; end: string | null }) {
	const res = await one('VacationResponse/set', {
		accountId,
		update: {
			singleton: {
				isEnabled: v.enabled,
				subject: v.subject || null,
				textBody: v.body || null,
				fromDate: v.start ? `${v.start}T00:00:00Z` : null,
				toDate: v.end ? `${v.end}T23:59:59Z` : null
			}
		}
	});
	if (failed(res, 'notUpdated')) throw new MailuUnavailable('vacation failed');
}

const UNSET_START = '1900-01-01';
const UNSET_END = '2999-12-31';

/** Same patch vocabulary as the Mailu adapter (never the password hash). */
export async function updateUser(email: string, patch: Record<string, unknown>): Promise<void> {
	const e = email.toLowerCase();
	const a = await accountOrThrow(e);
	const acc: Record<string, unknown> = {};
	// Stalwart refuses an empty string here; null clears it.
	if ('displayed_name' in patch && patch.displayed_name !== undefined) acc.description = String(patch.displayed_name).trim() || null;
	if ('quota_bytes' in patch && patch.quota_bytes !== undefined) {
		const n = Number(patch.quota_bytes);
		acc.quotas = n > 0 ? { ...(a.quotas ?? {}), maxDiskQuota: Math.round(n) } : Object.fromEntries(Object.entries(a.quotas ?? {}).filter(([k]) => k !== 'maxDiskQuota'));
	}
	if (patch.raw_password !== undefined) acc.credentials = credentials(String(patch.raw_password));
	if (patch.global_admin === true) acc.roles = { '@type': 'Admin' };
	const permChange: ((d: Record<string, true>) => void)[] = [];
	if (patch.enabled !== undefined)
		permChange.push((d) => {
			if (patch.enabled) delete d.authenticate;
			else d.authenticate = true;
		});
	if (patch.enable_imap !== undefined)
		permChange.push((d) => {
			if (patch.enable_imap) delete d.imapAuthenticate;
			else d.imapAuthenticate = true;
		});
	if (permChange.length) acc.permissions = permissionsWith(a, (d) => permChange.forEach((f) => f(d)));
	if (Object.keys(acc).length) await setAccount(a.id, acc);

	if (patch.change_pw_next_login !== undefined) {
		const on = patch.change_pw_next_login === true;
		await mustChangeStore.update((d) => {
			if (on) d[e] = true;
			else delete d[e];
		});
	}
	if (patch.comment !== undefined) {
		const c = String(patch.comment);
		await commentStore.update((d) => {
			if (c) d[e] = c;
			else delete d[e];
		});
	}
	if ('forward_enabled' in patch || 'forward_destination' in patch || 'forward_keep' in patch) {
		const prev = (await forwardStore.read())[e] ?? { on: false, to: [], keep: true };
		const meta: ForwardMeta = {
			on: patch.forward_enabled === undefined ? prev.on : patch.forward_enabled === true,
			to: Array.isArray(patch.forward_destination) ? (patch.forward_destination as string[]) : prev.to,
			keep: patch.forward_keep === undefined ? prev.keep : patch.forward_keep !== false
		};
		await applyScript(a.id, meta, (await labelStore.read())[e] ?? []);
		await forwardStore.update((d) => {
			d[e] = meta;
		});
	}
	if ('reply_enabled' in patch || 'reply_subject' in patch || 'reply_body' in patch || 'reply_startdate' in patch || 'reply_enddate' in patch) {
		const cur = (await vacations([a.id])).get(a.id);
		const start = patch.reply_startdate === undefined ? day(cur?.fromDate) : String(patch.reply_startdate);
		const end = patch.reply_enddate === undefined ? day(cur?.toDate) : String(patch.reply_enddate);
		await applyVacation(a.id, {
			enabled: patch.reply_enabled === undefined ? cur?.isEnabled === true : patch.reply_enabled === true,
			subject: patch.reply_subject === undefined ? (cur?.subject ?? '') : String(patch.reply_subject),
			body: patch.reply_body === undefined ? (cur?.textBody ?? '') : String(patch.reply_body),
			start: start && start !== UNSET_START ? start : null,
			end: end && end !== UNSET_END ? end : null
		});
	}
	// spam_* are global in Stalwart: see setSpamGlobal. Ignored per account.
}

// ---- aliases = mailing lists -------------------------------------------------

type List = Any & { id: string };
async function lists(): Promise<List[]> {
	const { domain } = getConfig();
	const r = await one('x:MailingList/get', { ids: null });
	return (r.list as List[]).filter((l) => typeof l.emailAddress === 'string' && l.emailAddress.toLowerCase().endsWith(`@${domain}`));
}
const toAlias = (l: List): MailuAlias => ({ email: String(l.emailAddress).toLowerCase(), destination: Object.keys(l.recipients ?? {}).sort(), comment: l.description ?? '' });
const recipients = (d: string[]) => Object.fromEntries(d.map((x) => [x.toLowerCase(), true]));

export async function listAliases(): Promise<MailuAlias[]> {
	return (await lists()).map(toAlias).sort((a, b) => a.email.localeCompare(b.email));
}

export async function getAlias(email: string): Promise<MailuAlias | null> {
	const l = (await lists()).find((x) => String(x.emailAddress).toLowerCase() === email.toLowerCase());
	return l ? toAlias(l) : null;
}

export async function createAlias(a: { email: string; destination: string[]; comment: string }): Promise<'ok' | 'exists'> {
	const res = await one('x:MailingList/set', { create: { n: { name: a.email.split('@')[0], domainId: await domainId(), description: a.comment.trim() || null, recipients: recipients(a.destination) } } });
	const f = failed(res, 'notCreated');
	if (f) {
		if (duplicate(f)) return 'exists';
		throw new MailuUnavailable('create failed');
	}
	return 'ok';
}

export async function updateAlias(email: string, a: { destination: string[]; comment: string }): Promise<void> {
	const l = (await lists()).find((x) => String(x.emailAddress).toLowerCase() === email.toLowerCase());
	if (!l) throw new MailuUnavailable('alias not found');
	const res = await one('x:MailingList/set', { update: { [l.id]: { description: a.comment.trim() || null, recipients: recipients(a.destination) } } });
	if (failed(res, 'notUpdated')) throw new MailuUnavailable('patch failed');
}

export async function deleteAlias(email: string): Promise<void> {
	const l = (await lists()).find((x) => String(x.emailAddress).toLowerCase() === email.toLowerCase());
	if (!l) return;
	const res = await one('x:MailingList/set', { destroy: [l.id] });
	if (failed(res, 'notDestroyed')) throw new MailuUnavailable('delete failed');
}

// ---- global spam filter -------------------------------------------------------

export type SpamGlobal = { enabled: boolean; threshold: number };

export async function getSpamGlobal(): Promise<SpamGlobal> {
	const s = (await one('x:SpamSettings/get', { ids: ['singleton'] })).list?.[0];
	if (!s) throw new MailuUnavailable('bad response');
	return { enabled: s.enable !== false, threshold: Number(s.scoreSpam ?? 5) };
}

/** threshold = score from which mail goes to Junk. The reject score always stays above it. */
export async function setSpamGlobal(v: SpamGlobal): Promise<void> {
	const cur = (await one('x:SpamSettings/get', { ids: ['singleton'] })).list?.[0] ?? {};
	const patch: Record<string, unknown> = { enable: v.enabled, scoreSpam: v.threshold };
	const reject = Number(cur.scoreReject ?? 0);
	if (reject > 0 && reject <= v.threshold) patch.scoreReject = Math.min(100, v.threshold + 10);
	const res = await one('x:SpamSettings/set', { update: { singleton: patch } });
	if (failed(res, 'notUpdated')) throw new MailuUnavailable('patch failed');
	// Stalwart keeps settings in memory: without a reload the new thresholds do nothing until a restart.
	const rl = await one('x:Action/set', { create: { r: { '@type': 'ReloadSettings' } } });
	if (failed(rl, 'notCreated')) throw new MailuUnavailable('reload failed');
}
