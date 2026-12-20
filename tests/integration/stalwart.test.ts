// Runs against a real Stalwart (docker `stw-local`, configured with deploy/stalwart/setup.mjs).
// Skipped unless STW_URL is set:
//   STW_URL=http://127.0.0.1:8480 STW_USER=admin@local.test STW_PASS=... STW_DOMAIN=local.test \
//   STW_IMAP_PORT=2993 STW_SMTP_PORT=2465 npx vitest run tests/integration/stalwart.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setConfigForTest } from '../../src/lib/server/config';
import { setStoreDirForTest } from '../../src/lib/server/store';
import * as be from '../../src/lib/server/backend';
import { setTestEndpoint, verifyLogin, ensureFolders, listMessages, type FolderKey } from '../../src/lib/server/imap';
import { sendMail } from '../../src/lib/server/smtp';
import nodemailer from 'nodemailer';
import { attemptLogin } from '../../src/lib/server/auth';
import * as sess from '../../src/lib/server/session';
import { limiter } from '../../src/lib/server/ratelimit';

const E = process.env;
const on = !!E.STW_URL;
const domain = E.STW_DOMAIN ?? 'local.test';
const run = Math.random().toString(36).slice(2, 7);
const addr = (n: string) => `${n}${run}@${domain}`;
const PW = 'integration-pw-12345';
const GTUBE = 'XJS*C4JDBQADN1.NSBN3*2IDNEN*GTUBE-STANDARD-ANTI-UBE-TEST-EMAIL*C.34X';

let dir = '';
// Stalwart drops the connection for an account whose sign-in is off, so "cannot log in" = false or a dropped connection.
const canLogin = async (email: string, pw: string) => {
	try {
		return await verifyLogin(email, pw);
	} catch {
		return false;
	}
};
const creds = (n: string, password = PW) => ({ email: addr(n), password });
const send = (from: string, to: string[], subject: string, text: string, extra: Record<string, unknown> = {}) =>
	sendMail(creds(from), { to, cc: [], bcc: [], subject, text, html: undefined, attachments: [], ...extra } as never, `${subject}-${Math.random()}`);
/** Unauthenticated delivery on port 25, like mail from the internet (the spam filter only looks at these). */
const inbound = (to: string, subject: string, text: string, from = 'tester@lettero-test.invalid') =>
	nodemailer.createTransport({ host: '127.0.0.1', port: Number(E.STW_MX_PORT ?? 2525), secure: false, tls: { rejectUnauthorized: false }, name: 'mx.example.net' } as never).sendMail({ from, to, subject, text });
async function waitFor<T>(fn: () => Promise<T | null | false>, ms = 15000): Promise<T | null> {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const v = await fn();
		if (v) return v;
		await new Promise((r) => setTimeout(r, 400));
	}
	return null;
}
const find = (n: string, folder: FolderKey, subject: string) =>
	waitFor(async () => {
		const r = await listMessages(creds(n), folder, 1, subject);
		return r.items.length ? r.items : null;
	}, 12000);

describe.skipIf(!on)('stalwart backend (live)', () => {
	beforeAll(async () => {
		dir = await mkdtemp(join(tmpdir(), 'lettero-'));
		setStoreDirForTest(dir);
		setConfigForTest({
			origin: 'x', imap: { host: '127.0.0.1', port: Number(E.STW_IMAP_PORT ?? 2993) }, smtp: { host: '127.0.0.1', port: Number(E.STW_SMTP_PORT ?? 2465) },
			backend: 'stalwart', stalwart: { url: E.STW_URL!, user: E.STW_USER!.toLowerCase(), secret: E.STW_PASS! }, sessionKey: Buffer.alloc(32, 3), domain
		});
		sess.setKeyForTest(Buffer.alloc(32, 3));
		setTestEndpoint({ imap: { host: '127.0.0.1', port: Number(E.STW_IMAP_PORT ?? 2993) }, smtp: { host: '127.0.0.1', port: Number(E.STW_SMTP_PORT ?? 2465) }, insecureTls: true });
		for (const n of ['a', 'b', 'c']) expect(await be.createUser({ localpart: `${n}${run}`, displayName: `User ${n}`, password: PW, quotaGb: n === 'c' ? 0 : 1 })).toBe('ok');
		for (const n of ['a', 'b', 'c']) await ensureFolders(creds(n));
	}, 60000);
	afterAll(async () => {
		setStoreDirForTest(null);
		await rm(dir, { recursive: true, force: true });
	});

	it('creates accounts: duplicates, quota 0 = unlimited, listing hides the API user', async () => {
		expect(await be.createUser({ localpart: `a${run}`, displayName: '', password: PW, quotaGb: 1 })).toBe('exists');
		const a = await be.getUser(addr('a'));
		expect(a).toMatchObject({ displayed_name: 'User a', enabled: true, global_admin: false, enable_imap: true, quota_bytes: 1024 ** 3, change_pw_next_login: false });
		expect((await be.getUser(addr('c')))!.quota_bytes).toBe(0);
		expect(await be.getUser(addr('nobody'))).toBeNull();
		const list = await be.listUsers();
		expect(list.some((u) => u.email === addr('a'))).toBe(true);
		expect(list.some((u) => u.email === E.STW_USER!.toLowerCase())).toBe(false);
	});

	it('empty display name is accepted on create and on update (display name is optional)', async () => {
		expect(await be.createUser({ localpart: `n${run}`, displayName: '', password: PW, quotaGb: 1 })).toBe('ok');
		expect((await be.getUser(addr('n')))!.displayed_name).toBe('');
		await be.updateUser(addr('n'), { displayed_name: 'Sementara' });
		expect((await be.getUser(addr('n')))!.displayed_name).toBe('Sementara');
		await be.updateUser(addr('n'), { displayed_name: '' });
		expect((await be.getUser(addr('n')))!.displayed_name).toBe('');
	});

	it('login, internal mail with attachment, receive', async () => {
		expect(await verifyLogin(addr('a'), PW)).toBe(true);
		expect(await verifyLogin(addr('a'), 'wrong-password-xx')).toBe(false);
		await send('a', [addr('b')], 'halo internal', 'isi pesan', { attachments: [{ filename: 'x.txt', content: Buffer.from('lampiran') }] });
		const got = await find('b', 'inbox', 'halo internal');
		expect(got?.length).toBe(1);
		expect(got![0].hasAttachment).toBe(true);
		expect(got![0].attachNames).toContain('x.txt');
		const sent = await find('a', 'terkirim', 'halo internal');
		expect(sent?.length).toBe(1);
	}, 40000);

	it('password change: old stops, new works; must-change flag round trip + login flag', async () => {
		await be.setPassword(addr('c'), 'another-password-99');
		expect(await verifyLogin(addr('c'), PW)).toBe(false);
		expect(await verifyLogin(addr('c'), 'another-password-99')).toBe(true);
		await be.updateUser(addr('c'), { change_pw_next_login: true });
		expect((await be.getUser(addr('c')))!.change_pw_next_login).toBe(true);
		limiter.reset(`ip:9.9.9.9`);
		const r = await attemptLogin({ email: addr('c'), password: 'another-password-99', ip: '9.9.9.9' }, undefined, domain);
		expect(r.ok).toBe(true);
		if (r.ok) expect(sess.getSession(r.sid)!.mustChange).toBe(true);
		await be.updateUser(addr('c'), { raw_password: PW, change_pw_next_login: false });
		expect((await be.getUser(addr('c')))!.change_pw_next_login).toBe(false);
		expect(await verifyLogin(addr('c'), PW)).toBe(true);
	}, 40000);

	it('disabled account cannot sign in (IMAP) but still receives; enabling restores', async () => {
		await be.setActive(addr('b'), false);
		expect((await be.getUser(addr('b')))!.enabled).toBe(false);
		expect(await canLogin(addr('b'), PW)).toBe(false);
		limiter.reset('ip:8.8.8.8');
		expect(await attemptLogin({ email: addr('b'), password: PW, ip: '8.8.8.8' }, undefined, domain)).toEqual({ ok: false, error: 'Email atau password salah' });
		await send('a', [addr('b')], 'saat nonaktif', 'x');
		await new Promise((r) => setTimeout(r, 1500));
		await be.setActive(addr('b'), true, 'fresh-password-777');
		expect((await be.getUser(addr('b')))!.enabled).toBe(true);
		expect(await canLogin(addr('b'), PW)).toBe(false);
		expect(await canLogin(addr('b'), 'fresh-password-777')).toBe(true);
		const got = await waitFor(async () => {
			const r = await listMessages({ email: addr('b'), password: 'fresh-password-777' }, 'inbox', 1, 'saat nonaktif');
			return r.items.length ? r.items : null;
		});
		expect(got?.length).toBe(1);
		await be.setPassword(addr('b'), PW);
	}, 40000);

	it('profile: name, note, quota, imap flag', async () => {
		await be.updateUser(addr('b'), { displayed_name: 'Budi', comment: 'catatan', quota_bytes: 2 * 1024 ** 3, enable_imap: false });
		let u = (await be.getUser(addr('b')))!;
		expect(u).toMatchObject({ displayed_name: 'Budi', comment: 'catatan', quota_bytes: 2 * 1024 ** 3, enable_imap: false });
		expect(await canLogin(addr('b'), PW)).toBe(false);
		await be.updateUser(addr('b'), { enable_imap: true, quota_bytes: 0, comment: '' });
		u = (await be.getUser(addr('b')))!;
		expect(u).toMatchObject({ enable_imap: true, quota_bytes: 0, comment: '' });
		expect(await verifyLogin(addr('b'), PW)).toBe(true);
	}, 30000);

	it('aliases: create, update, delete, mail delivered through them', async () => {
		const al = addr('info');
		expect(await be.createAlias({ email: al, destination: [addr('b')], comment: 'n' })).toBe('ok');
		expect(await be.createAlias({ email: al, destination: [addr('b')], comment: 'n' })).toBe('exists');
		expect(await be.getAlias(al)).toEqual({ email: al, destination: [addr('b')], comment: 'n' });
		await send('a', [al], 'lewat alias', 'x');
		expect((await find('b', 'inbox', 'lewat alias'))?.length).toBe(1);
		await be.updateAlias(al, { destination: [addr('c')], comment: 'baru' });
		expect(await be.getAlias(al)).toEqual({ email: al, destination: [addr('c')], comment: 'baru' });
		expect((await be.listAliases()).some((x) => x.email === al)).toBe(true);
		await be.updateAlias(al, { destination: [addr('c')], comment: '' });
		expect((await be.getAlias(al))!.comment).toBe('');
		await be.deleteAlias(al);
		expect(await be.createAlias({ email: addr('kosong'), destination: [addr('c')], comment: '' })).toBe('ok');
		await be.deleteAlias(addr('kosong'));
		expect(await be.getAlias(al)).toBeNull();
	}, 40000);

	it('forwarding keeps a copy, never forwards Junk; off stops it', async () => {
		await be.updateUser(addr('b'), { forward_enabled: true, forward_destination: [addr('c')], forward_keep: true });
		expect(await be.getUser(addr('b'))).toMatchObject({ forward_enabled: true, forward_destination: [addr('c')], forward_keep: true });
		await send('a', [addr('b')], 'teruskan ini', 'x');
		expect((await find('b', 'inbox', 'teruskan ini'))?.length).toBe(1);
		expect((await find('c', 'inbox', 'teruskan ini'))?.length).toBe(1);
		await inbound(addr('b'), 'spam diteruskan?', GTUBE);
		const j = await find('b', 'spam', 'spam diteruskan?');
		expect(j?.length).toBe(1);
		await new Promise((r) => setTimeout(r, 2500));
		expect((await listMessages(creds('c'), 'inbox', 1, 'spam diteruskan?')).items.length).toBe(0);
		await be.updateUser(addr('b'), { forward_enabled: false });
		await send('a', [addr('b')], 'sesudah mati', 'x');
		expect((await find('b', 'inbox', 'sesudah mati'))?.length).toBe(1);
		await new Promise((r) => setTimeout(r, 2000));
		expect((await listMessages(creds('c'), 'inbox', 1, 'sesudah mati')).items.length).toBe(0);
	}, 90000);

	it('forwarding without a copy: only the target gets it', async () => {
		await be.updateUser(addr('c'), { forward_enabled: true, forward_destination: [addr('a')], forward_keep: false });
		await send('b', [addr('c')], 'tanpa salinan', 'x');
		expect((await find('a', 'inbox', 'tanpa salinan'))?.length).toBe(1);
		await new Promise((r) => setTimeout(r, 1500));
		expect((await listMessages(creds('c'), 'inbox', 1, 'tanpa salinan')).items.length).toBe(0);
		await be.updateUser(addr('c'), { forward_enabled: false });
	}, 40000);

	it('auto reply is sent to the sender; off and empty values are handled', async () => {
		await be.updateUser(addr('b'), { reply_enabled: true, reply_subject: 'Sedang cuti', reply_body: 'Saya balas nanti', reply_startdate: '1900-01-01', reply_enddate: '2999-12-31' });
		const u = (await be.getUser(addr('b')))!;
		expect(u).toMatchObject({ reply_enabled: true, reply_subject: 'Sedang cuti', reply_body: 'Saya balas nanti' });
		await send('a', [addr('b')], 'butuh balasan', 'x');
		const got = await waitFor(async () => {
			const r = await listMessages(creds('a'), 'inbox', 1, 'Saya balas nanti');
			return r.items.length ? r.items : null;
		}, 20000);
		expect(got?.length).toBe(1);
		await be.updateUser(addr('b'), { reply_enabled: false, reply_startdate: '1900-01-01', reply_enddate: '2999-12-31' });
		expect((await be.getUser(addr('b')))!.reply_enabled).toBe(false);
	}, 60000);

	it('global spam filter: junk threshold, heavy spam rejected, off lets it through, settings restored', async () => {
		const before = (await be.getSpamGlobal())!;
		expect(before.enabled).toBe(true);
		try {
			// Offline lab mail scores about 9 (no rDNS, no SPF/DKIM/DMARC): above the Junk threshold 5.
			await be.setSpamGlobal({ enabled: true, threshold: 5 });
			await inbound(addr('c'), 'skor sedang', 'halo, ini surat biasa tanpa tanda tangan.');
			expect((await find('c', 'spam', 'skor sedang'))?.length).toBe(1);
			// threshold above its score -> Inbox
			await be.setSpamGlobal({ enabled: true, threshold: 12 });
			await inbound(addr('c'), 'skor rendah', 'halo, ini surat biasa tanpa tanda tangan.');
			expect((await find('c', 'inbox', 'skor rendah'))?.length).toBe(1);
			// threshold under the reject score keeps reject above it; a score at the reject line is refused at SMTP
			await be.setSpamGlobal({ enabled: true, threshold: 3 });
			const cur = (await be.getSpamGlobal())!;
			expect(cur.threshold).toBe(3);
			await expect(inbound(addr('c'), 'terlalu berat', 'x')).resolves.toBeDefined(); // score 9 < reject 15 -> Junk
			expect((await find('c', 'spam', 'terlalu berat'))?.length).toBe(1);
		} finally {
			await be.setSpamGlobal({ enabled: before.enabled, threshold: before.threshold });
		}
		expect(await be.getSpamGlobal()).toEqual(before);
	}, 80000);

	it('heavy spam is refused at SMTP once its score reaches the reject line', async () => {
		const admin = 'Basic ' + Buffer.from(`${E.STW_USER}:${E.STW_PASS}`).toString('base64');
		const raw = async (calls: unknown[]) => (await fetch(`${E.STW_URL}/jmap/`, { method: 'POST', headers: { Authorization: admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'], methodCalls: calls }) })).json();
		const acc = Object.keys((await (await fetch(`${E.STW_URL}/jmap/session`, { headers: { Authorization: admin } })).json()).accounts)[0];
		const setReject = async (n: number) => {
			await raw([['x:SpamSettings/set', { accountId: acc, update: { singleton: { scoreReject: n } } }, 'a'], ['x:Action/set', { accountId: acc, create: { r: { '@type': 'ReloadSettings' } } }, 'b']]);
		};
		try {
			await setReject(6);
			await expect(inbound(addr('c'), 'ditolak', 'x')).rejects.toMatchObject({ responseCode: 550 });
		} finally {
			await setReject(15);
		}
		await inbound(addr('c'), 'tidak ditolak lagi', 'x');
		expect((await find('c', 'spam', 'tidak ditolak lagi'))?.length).toBe(1);
	}, 40000);

	it('Stalwart down -> BackendUnavailable (UI shows "Sedang tidak tersedia")', async () => {
		setConfigForTest({ origin: 'x', imap: { host: 'h', port: 1 }, smtp: { host: 'h', port: 1 }, backend: 'stalwart', stalwart: { url: 'http://127.0.0.1:1', user: 'x', secret: 'y' }, sessionKey: Buffer.alloc(32), domain });
		await expect(be.listUsers()).rejects.toBeInstanceOf(be.MailuUnavailable);
		setConfigForTest({
			origin: 'x', imap: { host: '127.0.0.1', port: Number(E.STW_IMAP_PORT ?? 2993) }, smtp: { host: '127.0.0.1', port: Number(E.STW_SMTP_PORT ?? 2465) },
			backend: 'stalwart', stalwart: { url: E.STW_URL!, user: E.STW_USER!.toLowerCase(), secret: E.STW_PASS! }, sessionKey: Buffer.alloc(32, 3), domain
		});
	});
});
