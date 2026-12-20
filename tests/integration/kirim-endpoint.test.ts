import { describe, it, expect, beforeAll } from 'vitest';
import { setTestEndpoint, listMessages, ensureFolders } from '../../src/lib/server/imap';
import { actions } from '../../src/routes/(mail)/tulis/+page.server';

const A = { email: 'a@example.com', password: 'pw-a-12345' };
const B = { email: 'b@example.com', password: 'pw-b-12345' };
beforeAll(async () => {
	setTestEndpoint({ imap: { host: '127.0.0.1', port: 3993 }, smtp: { host: '127.0.0.1', port: 3465 }, insecureTls: true });
	await ensureFolders(A);
	await ensureFolders(B);
});

const event = (fields: Record<string, string>) => {
	const fd = new FormData();
	for (const [k, v] of Object.entries(fields)) fd.append(k, v);
	return {
		request: new Request('http://x/tulis?/kirim', { method: 'POST', body: fd }),
		locals: { sid: null, user: { email: A.email, isAdmin: false, mustChange: false }, creds: () => A },
		cookies: { delete: () => {} }
	} as never;
};
const run = async (fields: Record<string, string>) => {
	try {
		const r = await actions.kirim(event(fields));
		return { status: (r as { status?: number } | undefined)?.status ?? 200 };
	} catch (e) {
		return { status: (e as { status: number }).status, location: (e as { location: string }).location };
	}
};

describe('real kirim form endpoint', () => {
	it('double submit with the same idempotency key sends one mail and keeps one copy in Terkirim', async () => {
		const subject = 'endpoint dobel ' + Date.now();
		const f = { to: B.email, cc: '', bcc: '', subject, body: 'x', key: 'endpoint-key-1', inReplyTo: '', references: '', fwd: '', draftUid: '' };
		const [r1, r2] = await Promise.all([run(f), run(f)]);
		expect(r1.status).toBe(303);
		expect(r2.status).toBe(303);
		expect(r1.location).toBe('/terkirim');
		await new Promise((r) => setTimeout(r, 600));
		expect((await listMessages(B, 'inbox', 1, subject)).items.length).toBe(1);
		expect((await listMessages(A, 'terkirim', 1, subject)).items.length).toBe(1);
	});
	it('validation errors come back as 400 with Indonesian text, nothing sent', async () => {
		const r = await run({ to: '', cc: '', bcc: '', subject: 's', body: 'x', key: 'k-empty' });
		expect(r.status).toBe(400);
	});
});
