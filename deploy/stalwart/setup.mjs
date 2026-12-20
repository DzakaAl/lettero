#!/usr/bin/env node
// Idempotent configuration of Stalwart v1.3.x through its JMAP management API.
// No secrets in this file: everything comes from the environment.
//
//   STW_URL          base URL of the admin HTTP listener   (default http://127.0.0.1:8480)
//   STW_USER/STW_PASS  admin account used to run the setup  (required)
//   MAIL_DOMAIN      mail domain                            (required)
//   APP_IP           comma list of IPs the Lettero app connects from as Stalwart sees them (default 127.0.0.1) -> AllowedIp
//                    Behind docker port mapping the app shows up as the bridge gateway, e.g. 172.17.0.1
//   TLS_CERT/TLS_KEY paths INSIDE the container to PEM files (default /etc/stalwart/tls/fullchain.pem / privkey.pem)
//   DKIM_KEY_FILE    PEM private key (RSA) to import with selector DKIM_SELECTOR (default dkim). Skipped when unset.
//   DKIM_SELECTOR    default "dkim"
//   SPAM_THRESHOLD / SPAM_REJECT  Junk and reject scores (default 6 / 15, like the Mailu server)
//   BAN_MINUTES      failed-login ban length (default 60)
//   AUTH_BAN_COUNT   failed logins per hour before a ban (default 20)
//   LOG_LEVEL        console log level: error|warn|info|debug|trace (default info)
import { readFileSync } from 'node:fs';

const env = process.env;
const URL_ = (env.STW_URL ?? 'http://127.0.0.1:8480').replace(/\/$/, '');
const need = (k) => { if (!env[k]) { console.error(`Missing env ${k}`); process.exit(2); } return env[k]; };
const auth = 'Basic ' + Buffer.from(`${need('STW_USER')}:${need('STW_PASS')}`).toString('base64');
const DOMAIN = need('MAIL_DOMAIN').toLowerCase();
const APP_IPS = (env.APP_IP ?? '127.0.0.1').split(',').map((x) => x.trim()).filter(Boolean);
const BAN_MS = Number(env.BAN_MINUTES ?? 60) * 60_000;

let account = null;
async function jmap(calls) {
	const r = await fetch(`${URL_}/jmap/`, {
		method: 'POST',
		headers: { Authorization: auth, 'Content-Type': 'application/json' },
		body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'], methodCalls: calls.map(([m, a], i) => [m, { accountId: account, ...a }, `c${i}`]) })
	});
	if (!r.ok) throw new Error(`HTTP ${r.status} on ${calls[0][0]}`);
	const j = await r.json();
	return j.methodResponses.map(([name, body]) => { if (name === 'error') throw new Error(`${calls[0][0]}: ${JSON.stringify(body)}`); return body; });
}
async function one(method, args) { return (await jmap([[method, args]]))[0]; }
function must(res, what) {
	for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) if (res[k] && Object.keys(res[k]).length) throw new Error(`${what}: ${JSON.stringify(res[k])}`);
	return res;
}
const list = async (type) => (await one(`x:${type}/get`, { ids: null })).list;
const single = async (type, patch) => { must(await one(`x:${type}/set`, { update: { singleton: patch } }), type); console.log('ok', type); };

// session -> own account id
{
	const r = await fetch(`${URL_}/jmap/session`, { headers: { Authorization: auth } });
	if (!r.ok) { console.error('Cannot log in to Stalwart admin API'); process.exit(1); }
	const s = await r.json();
	account = Object.keys(s.accounts)[0];
}

// 1. domain
let domain = (await list('Domain')).find((d) => d.name === DOMAIN);
if (!domain) {
	const res = must(await one('x:Domain/set', { create: { d: { name: DOMAIN } } }), 'domain');
	domain = { id: res.created.d.id };
	console.log('ok domain created');
}
const domainId = domain.id;

// 2. listeners: only smtp(25) smtps(465) imaps(993) + the http admin listener. No pop3, managesieve, https(443).
{
	const ls = await list('NetworkListener');
	const drop = ls.filter((l) => ['pop3s', 'sieve', 'https'].includes(l.name)).map((l) => l.id);
	if (drop.length) must(await one('x:NetworkListener/set', { destroy: drop }), 'listeners');
	console.log('ok listeners; remaining:', (await list('NetworkListener')).map((l) => l.name).join(','));
}

// 3. HTTP: no DAV endpoints; client IP from the socket
await single('Http', {
	allowedEndpoints: { match: { 0: { if: "starts_with(path, '/dav') || starts_with(path, '/.well-known/caldav') || starts_with(path, '/.well-known/carddav') || starts_with(path, '/.well-known/webdav')", then: '404' } }, else: '200' }
});

// 4. failed-login bans are temporary; the app IP is never banned
await single('Security', {
	authBanRate: { count: Number(env.AUTH_BAN_COUNT ?? 20), period: 3_600_000 },
	authBanPeriod: BAN_MS,
	abuseBanPeriod: BAN_MS,
	loiterBanPeriod: BAN_MS,
	scanBanPeriod: BAN_MS
});
{
	const allowed = await list('AllowedIp');
	for (const ip of APP_IPS) {
		if (!allowed.some((a) => a.address === ip)) must(await one('x:AllowedIp/set', { create: { a: { address: ip, reason: 'Lettero app' } } }), 'allowedip');
	}
	console.log('ok AllowedIp', APP_IPS.join(','));
}

// 5. inbound throttles loosened so real mail is not refused
{
	const th = await list('MtaInboundThrottle');
	const upd = {};
	for (const t of th) {
		if (t.description === 'Sender IP throttle') upd[t.id] = { rate: { count: 100, period: 1000 } };
		if (t.description === 'Sender address to recipient throttle') upd[t.id] = { rate: { count: 1000, period: 3_600_000 } };
	}
	if (Object.keys(upd).length) must(await one('x:MtaInboundThrottle/set', { update: upd }), 'throttle');
	console.log('ok throttles');
}

// 6. user sieve: enough redirects for the 10 forward targets Lettero allows
await single('SieveUserInterpreter', { maxRedirects: 10 });

// 7. spam: global switch + thresholds (Lettero edits enable/scoreSpam; defaults match Mailu: Junk at 6, reject at 15).
await single('SpamSettings', { enable: true, scoreSpam: Number(env.SPAM_THRESHOLD ?? 6), scoreReject: Number(env.SPAM_REJECT ?? 15) });

// 8. TLS certificate from files (certbot on the server); reload after renewal, see RUNBOOK.md
{
	const certPath = env.TLS_CERT ?? '/etc/stalwart/tls/fullchain.pem';
	const keyPath = env.TLS_KEY ?? '/etc/stalwart/tls/privkey.pem';
	const certs = await list('Certificate');
	let cert = certs.find((c) => c.certificate?.filePath === certPath);
	if (!cert) {
		const res = must(await one('x:Certificate/set', { create: { c: { certificate: { '@type': 'File', filePath: certPath }, privateKey: { '@type': 'File', filePath: keyPath } } } }), 'certificate');
		cert = { id: res.created.c.id };
	}
	await single('SystemSettings', { defaultCertificateId: cert.id });
	await one('x:Domain/set', { update: { [domainId]: { certificateManagement: { '@type': 'Manual' } } } });
}

// 9. DKIM: imported key with a fixed selector instead of the auto-rotating ones
if (env.DKIM_KEY_FILE) {
	const selector = env.DKIM_SELECTOR ?? 'dkim';
	const sigs = await list('DkimSignature');
	const mine = sigs.filter((s) => s.domainId === domainId);
	if (!mine.some((s) => s.selector === selector)) {
		const pem = readFileSync(env.DKIM_KEY_FILE, 'utf8');
		must(await one('x:DkimSignature/set', { create: { k: { '@type': 'Dkim1RsaSha256', domainId, selector, privateKey: { '@type': 'Text', secret: pem } } } }), 'dkim');
	}
	const auto = mine.filter((s) => s.selector !== selector).map((s) => s.id);
	must(await one('x:Domain/set', { update: { [domainId]: { dkimManagement: { '@type': 'Manual' } } } }), 'domain dkim');
	if (auto.length) must(await one('x:DkimSignature/set', { destroy: auto }), 'dkim cleanup');
	console.log('ok DKIM selector', selector);
}

// 10. logging: one info-level tracer to the console, so `docker logs stalwart` shows deliveries (rotation by docker, see docker-compose.yml)
{
	const tr = await list('Tracer');
	const out = tr.find((t) => t['@type'] === 'Stdout');
	if (!out) must(await one('x:Tracer/set', { create: { t: { '@type': 'Stdout', level: env.LOG_LEVEL ?? 'info', enable: true, ansi: false } } }), 'tracer');
	else must(await one('x:Tracer/set', { update: { [out.id]: { level: env.LOG_LEVEL ?? 'info', enable: true } } }), 'tracer');
	console.log('ok Tracer stdout', env.LOG_LEVEL ?? 'info');
}

// Settings live in memory: reload them (listener changes still need a container restart).
must(await one('x:Action/set', { create: { r: { '@type': 'ReloadSettings' } } }), 'reload');
must(await one('x:Action/set', { create: { r: { '@type': 'ReloadTlsCertificates' } } }), 'reload tls');
console.log('ok reload (restart the container once if the listener list changed)');
console.log('SETUP DONE');
