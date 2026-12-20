import { describe, it, expect, beforeAll } from 'vitest';
import { listStarred, setFlagged, getMessage, getPart, attachmentsFromStructure, setTestEndpoint, verifyLogin, ensureFolders, listMessages, moveTo, deleteForever, setSeen, getUnreadCounts, appendSent, getRaw, saveDraft, withClient, FOLDERS } from '../../src/lib/server/imap';
import { sendMail } from '../../src/lib/server/smtp';
import { toUserMessage } from '../../src/lib/server/errors';

const A = { email: 'a@example.com', password: 'pw-a-12345' };
const B = { email: 'b@example.com', password: 'pw-b-12345' };

beforeAll(async () => {
	await fetch('http://127.0.0.1:8080/api/mail/purge', { method: 'POST' });
	setTestEndpoint({ imap: { host: '127.0.0.1', port: 3993 }, smtp: { host: '127.0.0.1', port: 3465 }, insecureTls: true });
	await ensureFolders(A);
	await ensureFolders(B);
});

const mk = (i: number) => Buffer.from(`From: x@example.com\r\nTo: b@example.com\r\nSubject: bulk ${i}\r\nDate: Mon, 14 Dec 2026 10:00:00 +0000\r\n\r\nbody ${i}\r\n`);

describe('imap', () => {
	it('login ok / fail', async () => {
		expect(await verifyLogin(A.email, A.password)).toBe(true);
		expect(await verifyLogin(A.email, 'wrong-password')).toBe(false);
		await expect(verifyLogin(A.email, 'wrong-password')).resolves.toBe(false);
	});
	it('send with attachment, idempotent', async () => {
		const msg = { to: [B.email], cc: [], bcc: [], subject: 'uji lampiran', text: 'halo', attachments: [{ filename: 'a.txt', contentType: 'text/plain', content: Buffer.from('isi') }] };
		await sendMail(A, msg, 'key-1');
		await sendMail(A, msg, 'key-1');
		await new Promise((r) => setTimeout(r, 500));
		const inb = await listMessages(B, 'inbox', 1, 'uji lampiran');
		expect(inb.items.length).toBe(1);
		expect(inb.items[0].hasAttachment).toBe(true);
		expect(inb.items[0].attachNames).toEqual(['a.txt']);
		const sent = await listMessages(A, 'terkirim', 1, 'uji lampiran');
		expect(sent.items.length).toBe(1);
	});
	it('paging 120', async () => {
		await withClient(B, async (c) => {
			for (let i = 0; i < 120; i++) await c.append('Drafts', mk(i));
		});
		const p1 = await listMessages(B, 'draf', 1);
		const p2 = await listMessages(B, 'draf', 2);
		const p3 = await listMessages(B, 'draf', 3);
		expect([p1.items.length, p2.items.length, p3.items.length]).toEqual([50, 50, 20]);
		expect(p1.total).toBe(120);
		expect(p1.items[0].uid).toBeGreaterThan(p1.items[1].uid);
		const s = await listMessages(B, 'draf', 1, 'bulk 77');
		expect(s.items.length).toBe(1);
	});
	it('move spam/sampah, delete only in sampah, unread counts', async () => {
		await appendSent(A, mk(1)); // goes to Sent
		const l = await listMessages(A, 'terkirim', 1, 'bulk 1');
		const uid = l.items[0].uid;
		await moveTo(A, 'terkirim', [uid], 'spam');
		expect((await listMessages(A, 'spam', 1, 'bulk 1')).items.length).toBe(1);
		await expect(deleteForever(A, 'spam', [uid])).rejects.toThrow();
		const u2 = (await listMessages(A, 'spam', 1, 'bulk 1')).items[0].uid;
		await moveTo(A, 'spam', [u2], 'sampah');
		const u3 = (await listMessages(A, 'sampah', 1, 'bulk 1')).items[0].uid;
		await setSeen(A, 'sampah', [u3], false);
		expect((await getUnreadCounts(A)).sampah).toBe(1);
		await setSeen(A, 'sampah', [u3], true);
		expect((await getUnreadCounts(A)).sampah).toBe(0);
		await deleteForever(A, 'sampah', [u3]);
		expect((await listMessages(A, 'sampah', 1)).total).toBe(0);
	});
	it('draft + raw', async () => {
		const uid = await saveDraft(A, mk(9));
		expect(uid).toBeGreaterThan(0);
		expect((await getRaw(A, 'draf', uid)).toString()).toContain('bulk 9');
	});
	it('error mapping', () => {
		expect(toUserMessage({ authenticationFailed: true })).toBe('Email atau password salah');
		expect(toUserMessage({ code: 'ECONNREFUSED' })).toContain('tidak bisa dihubungi');
		expect(toUserMessage(new Error('x'))).toBe('Terjadi kesalahan. Coba lagi.');
		void FOLDERS;
	});
});

describe('round 2: star, structure attachments, streamed download', () => {
	it('star toggles and Berbintang lists across Kotak Masuk and Terkirim', async () => {
		await sendMail(A, { to: [B.email], cc: [], bcc: [], subject: 'bintang uji', text: 'x', attachments: [{ filename: 'lampiran-besar.bin', contentType: 'application/octet-stream', content: Buffer.alloc(300_000, 7) }] }, 'star-1');
		await new Promise((r) => setTimeout(r, 500));
		const inb = (await listMessages(B, 'inbox', 1, 'bintang uji')).items[0];
		expect(inb.flagged).toBe(false);
		await setFlagged(B, 'inbox', [inb.uid], true);
		const sent = (await listMessages(A, 'terkirim', 1, 'bintang uji')).items[0];
		await setFlagged(A, 'terkirim', [sent.uid], true);
		const stB = await listStarred(B, 1);
		expect(stB.items.map((i) => i.subject)).toContain('bintang uji');
		expect(stB.items.every((i) => i.flagged)).toBe(true);
		expect((await listStarred(A, 1, 'bintang uji')).items[0].folder).toBe('terkirim');
		expect((await listStarred(B, 1, 'tidak-ada-ini')).total).toBe(0);
		await setFlagged(B, 'inbox', [inb.uid], false);
		expect((await listStarred(B, 1)).items.some((i) => i.subject === 'bintang uji')).toBe(false);
	});
	it('attachments come from the IMAP structure and stream intact', async () => {
		const inb = (await listMessages(B, 'inbox', 1, 'bintang uji')).items[0];
		const m = await getMessage(B, 'inbox', inb.uid, false);
		expect(m.attachments).toHaveLength(1);
		expect(m.attachments[0]).toMatchObject({ filename: 'lampiran-besar.bin' });
		const p = await getPart(B, 'inbox', inb.uid, m.attachments[0].part);
		const chunks: Buffer[] = [];
		for await (const c of p.stream) chunks.push(c as Buffer);
		expect(Buffer.concat(chunks).equals(Buffer.alloc(300_000, 7))).toBe(true);
		await expect(getPart(B, 'inbox', inb.uid, '1')).rejects.toThrow('NOT_FOUND');
		await expect(getPart(B, 'inbox', inb.uid, '99')).rejects.toThrow('NOT_FOUND');
	});
	it('structure walker: skips inline cid images and text bodies, keeps empty attachment', () => {
		const tree = { type: 'multipart/mixed', childNodes: [
			{ part: '1', type: 'text/plain', size: 5 },
			{ part: '2', type: 'image/png', id: '<x>', disposition: 'inline', size: 9 },
			{ part: '3', type: 'application/pdf', disposition: 'attachment', dispositionParameters: { filename: 'a.pdf' }, size: 0 }
		] };
		expect(attachmentsFromStructure(tree)).toEqual([{ part: '3', filename: 'a.pdf', size: 0, contentType: 'application/pdf' }]);
	});
});
