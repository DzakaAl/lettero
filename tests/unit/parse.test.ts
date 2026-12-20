import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMessage } from '../../src/lib/server/parse';

const f = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url));

describe('parseMessage', () => {
	it('plain', async () => {
		const m = await parseMessage(f('plain.eml'), 1, { showImages: false });
		expect(m.subject).toBe('Halo');
		expect(m.from).toEqual({ name: 'Budi', address: 'budi@example.com' });
		expect(m.text).toContain('Isi pesan biasa');
		expect(m.html).toBeNull();
	});
	it('html with script and tracker', async () => {
		const m = await parseMessage(f('html-script.eml'), 2, { showImages: false });
		expect(m.html).not.toMatch(/<script|onclick|javascript:|tracker\.example/);
		expect(m.hasRemoteImages).toBe(true);
	});
	it('iso-8859-1 subject', async () => {
		const m = await parseMessage(f('iso-8859-1-subject.eml'), 3, { showImages: false });
		expect(m.subject).toBe('Café été');
		expect(m.text).toContain('Café');
	});
	it('missing subject', async () => {
		const m = await parseMessage(f('no-text-part.eml'), 4, { showImages: false });
		expect(m.subject).toBe('(tanpa subjek)');
	});
	it('cid images become data urls', async () => {
		const m = await parseMessage(f('cid-inline-image.eml'), 5, { showImages: false });
		expect(m.html).toContain('data:image/png;base64,');
		expect(m.html).not.toContain('cid:');
		expect(m.hasRemoteImages).toBe(false);
	});
	it('no text part: text from html', async () => {
		const m = await parseMessage(f('no-text-part.eml'), 6, { showImages: false });
		expect(m.text).toContain('Halo dunia');
		expect(m.text).not.toContain('<p>');
	});
	it('attachments incl. empty one', async () => {
		const m = await parseMessage(f('attachment.eml'), 7, { showImages: false });
		expect(m.attachments.map((a) => a.filename)).toEqual(['a.pdf', 'kosong.txt']);
		expect(m.attachments[1].size).toBe(0);
	});
});
