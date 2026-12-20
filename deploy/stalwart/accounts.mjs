#!/usr/bin/env node
// Small admin helper: create / disable / list Stalwart accounts from the command line, without the web app.
//   STW_URL STW_USER STW_PASS MAIL_DOMAIN are read from the environment (same as setup.mjs).
//   node accounts.mjs create budi [--admin] [--quota-gb 5] [--name "Budi S"] [--password XXXX]   -> prints the password (generated when not given)
//   node accounts.mjs disable uji          sign-in refused, mail still delivered
//   node accounts.mjs list
import { randomBytes } from 'node:crypto';
const env = process.env;
const need = (k) => { if (!env[k]) { console.error(`Missing env ${k}`); process.exit(2); } return env[k]; };
const URL_ = (env.STW_URL ?? 'http://127.0.0.1:8480').replace(/\/$/, '');
const auth = 'Basic ' + Buffer.from(`${need('STW_USER')}:${need('STW_PASS')}`).toString('base64');
const DOMAIN = need('MAIL_DOMAIN').toLowerCase();
const [cmd, who, ...rest] = process.argv.slice(2);
const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };

const session = await (await fetch(`${URL_}/jmap/session`, { headers: { Authorization: auth } })).json();
const me = Object.keys(session.accounts)[0];
const call = async (m, a) => {
	const r = await (await fetch(`${URL_}/jmap/`, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'], methodCalls: [[m, { accountId: me, ...a }, 'c']] }) })).json();
	if (r.methodResponses[0][0] === 'error') throw new Error(JSON.stringify(r.methodResponses[0][1]));
	return r.methodResponses[0][1];
};
const accounts = async () => (await call('x:Account/get', { ids: null })).list.filter((a) => a['@type'] === 'User');
const domainId = async () => (await call('x:Domain/get', { ids: null })).list.find((d) => d.name === DOMAIN).id;

if (cmd === 'list') {
	for (const a of await accounts()) console.log(a.emailAddress, a.roles?.['@type'], a.permissions?.disabledPermissions?.authenticate ? 'DISABLED' : 'active', a.usedDiskQuota ?? 0);
} else if (cmd === 'create' && who) {
	const local = who.split('@')[0].toLowerCase();
	const password = opt('--password') ?? randomBytes(15).toString('base64url');
	const quota = Math.round(Number(opt('--quota-gb') ?? 0) * 1024 ** 3);
	const res = await call('x:Account/set', { create: { n: { '@type': 'User', name: local, domainId: await domainId(), description: opt('--name') || null, credentials: { 0: { '@type': 'Password', secret: password } }, roles: { '@type': rest.includes('--admin') ? 'Admin' : 'User' }, quotas: quota ? { maxDiskQuota: quota } : {} } } });
	if (res.notCreated) { console.error('FAILED', JSON.stringify(res.notCreated)); process.exit(1); }
	console.log(`${local}@${DOMAIN} ${password}`);
} else if (cmd === 'disable' && who) {
	const a = (await accounts()).find((x) => x.emailAddress === `${who.split('@')[0]}@${DOMAIN}`);
	if (!a) { console.error('not found'); process.exit(1); }
	const p = a.permissions ?? {};
	await call('x:Account/set', { update: { [a.id]: { permissions: { '@type': 'Merge', enabledPermissions: p.enabledPermissions ?? {}, disabledPermissions: { ...(p.disabledPermissions ?? {}), authenticate: true } } } } });
	console.log('disabled', a.emailAddress);
} else {
	console.error('usage: accounts.mjs create <local> [--admin] [--quota-gb N] [--name X] [--password P] | disable <local> | list');
	process.exit(2);
}
