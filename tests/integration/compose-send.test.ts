import { describe, it, expect, beforeAll } from 'vitest';
import { setTestEndpoint, listMessages, ensureFolders } from '../../src/lib/server/imap';
import { submitCompose } from '../../src/lib/server/send';

const A = { email: 'a@example.com', password: 'pw-a-12345' };
const B = { email: 'b@example.com', password: 'pw-b-12345' };
beforeAll(async () => {
	setTestEndpoint({ imap: { host: '127.0.0.1', port: 3993 }, smtp: { host: '127.0.0.1', port: 3465 }, insecureTls: true });
	await ensureFolders(A);
	await ensureFolders(B);
});

describe('submitCompose', () => {
	it('double submit with same key sends once (two tabs / double click)', async () => {
		const input = { to: B.email, cc: '', bcc: '', subject: 'klik dua kali', body: 'x', key: 'k-dbl', attachments: [] };
		const [r1, r2] = await Promise.all([submitCompose(A, input), submitCompose(A, input)]);
		expect(r1.ok && r2.ok).toBe(true);
		await new Promise((r) => setTimeout(r, 500));
		expect((await listMessages(B, 'inbox', 1, 'klik dua kali')).items.length).toBe(1);
		expect((await listMessages(A, 'terkirim', 1, 'klik dua kali')).items.length).toBe(1);
	});
	it('empty To and invalid address are rejected without sending', async () => {
		const base = { cc: '', bcc: '', subject: 'x', body: 'x', key: 'k2', attachments: [] };
		expect(await submitCompose(A, { ...base, to: '' })).toEqual({ ok: false, error: 'Isi penerima email' });
		expect(await submitCompose(A, { ...base, to: 'abc' })).toEqual({ ok: false, error: 'Alamat email tidak valid' });
	});
});
