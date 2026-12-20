import { describe, it, expect } from 'vitest';
import { setConfigForTest } from '../../src/lib/server/config';
import { sanitizeMail } from '../../src/lib/server/sanitize';

setConfigForTest({ origin: 'https://mail.example.com', imap: { host: 'h', port: 1 }, smtp: { host: 'h', port: 1 }, mailu: { url: 'u', host: 'h', token: 't' }, sessionKey: Buffer.alloc(32), domain: 'example.com' });

describe('sanitizeMail', () => {
	it('strips scripts, handlers, javascript: links', () => {
		const { html } = sanitizeMail('<p onclick="x()">a<script>alert(1)</script><a href="javascript:alert(1)">b</a></p>', false);
		expect(html).not.toMatch(/script|onclick|javascript:/i);
	});
	it('blocks remote images until asked', () => {
		const r = sanitizeMail('<img src="https://tracker.example/p.gif">', false);
		expect(r.hasRemoteImages).toBe(true);
		expect(r.html).not.toContain('tracker.example');
		expect(sanitizeMail('<img src="https://tracker.example/p.gif">', true).html).toContain('tracker.example');
	});
	it('adds target and rel on links', () => {
		const { html } = sanitizeMail('<a href="https://ok.example/">x</a>', false);
		expect(html).toContain('target="_blank"');
		expect(html).toContain('rel="noopener noreferrer"');
	});
	it('drops style url(), forms, iframes', () => {
		const { html } = sanitizeMail('<div style="background:url(https://t.example/x)">x</div><form><input></form><iframe src="https://e.example"></iframe>', true);
		expect(html).not.toMatch(/url\(|<form|<input|<iframe|t\.example/);
	});
	it('drops relative and same-origin src/href', () => {
		const h = '<a href="/kelola">a</a><a href="?x=1">b</a><a href="#t">c</a><a href="https://mail.example.com/logout">d</a><a href="https://ok.example/">e</a><img src="/lampiran/inbox/1/0"><img src="https://mail.example.com/x.png"><img src="cid-missing">';
		const { html } = sanitizeMail(h, true);
		expect(html).not.toMatch(/\/kelola|\?x=1|#t|mail\.example\.com|\/lampiran|cid-missing/);
		expect(html).toContain('https://ok.example/');
	});
	it('renders blocked remote images as a placeholder with alt text', () => {
		const { html } = sanitizeMail('<img src="https://t.example/p.gif" alt="Logo GitHub">', false);
		expect(html).toContain('class="blocked-img"');
		expect(html).toContain('Logo GitHub');
		expect(html).not.toContain('<img');
	});
});

describe('sanitizeMail broken sources', () => {
	it('same-origin or relative img becomes a placeholder or is dropped, never a broken img', () => {
		const a = sanitizeMail('<img src="/x.png" alt="Logo"><img src="https://mail.example.com/y.png"><img src="/z.png">', true).html;
		expect(a).not.toContain('<img');
		expect(a).toContain('Logo');
	});
});
