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

describe('sanitizeMail layout', () => {
	it('keeps layout styles and presentational attributes', () => {
		const { html } = sanitizeMail('<table bgcolor="#ffffff" height="10"><tr><td class="b" style="padding:24px 0;font-family:\'Segoe UI\',Arial;line-height:20px;color:#333 !important"><a style="display:inline-block;border-radius:4px" href="https://a.example">x</a></td></tr></table>', true);
		for (const s of ['bgcolor="#ffffff"', 'class="b"', 'padding:24px 0', 'Segoe UI', 'line-height:20px', 'color:#333!important', 'display:inline-block', 'border-radius:4px']) expect(html).toContain(s);
	});
	it('keeps hidden preheaders hidden and drops the title text', () => {
		const { html } = sanitizeMail('<head><title>JUDUL</title></head><div style="display:none;max-height:0;font-size:0">pre</div>', true);
		expect(html).toContain('display:none;max-height:0;font-size:0');
		expect(html).not.toContain('JUDUL');
	});
	it('keeps style blocks with media queries, without Outlook-only and dark ones', () => {
		const { html } = sanitizeMail('<!--[if mso]><style>.mso{color:red}</style><![endif]--><!--[if !mso]><!--><style>.a{padding:1px}</style><!--<![endif]--><style>@media only screen and (max-width:600px){.c{width:100%!important}}@media (prefers-color-scheme:dark){.d{color:#fff}}</style><p class="a c">x</p>', true);
		expect(html).toContain('.a{padding:1px}');
		expect(html).toContain('@media only screen and (max-width:600px){.c{width:100%!important}');
		expect(html).not.toMatch(/\.mso|\.d\{/);
	});
	it('moves the body look to a wrapper', () => {
		expect(sanitizeMail('<body bgcolor="#eeeeee" style="padding:5px">x</body>', true).html).toBe('<div style="background-color:#eeeeee;padding:5px">x</div>');
	});
	it('placeholder keeps the image size, tracking pixels vanish', () => {
		const { html } = sanitizeMail('<img src="https://t.example/a.png" width="200" height="50" style="display:block"><img src="https://t.example/p.gif" width="1" height="1">', false);
		expect(html).toContain('width:200px;height:50px;display:block');
		expect(html.match(/blocked-img/g)).toHaveLength(1);
	});
});

describe('sanitizeMail CSS safety', () => {
	const bad = [
		'background-image:url(https://t.example/x)', 'background:u\\72l(https://t.example/x)', 'background:url("https://t.example/x")', "background:url('https://t.example/a)b')",
		'background-image:image-set("https://t.example/x" 1x)', 'background:url/**/(https://t.example/x)', 'list-style:url(https://t.example/x)', 'border-image:url(https://t.example/x)',
		'cursor:url(https://t.example/x)', 'content:url(https://t.example/x)', 'width:expression(alert(1))', '-moz-binding:url(https://t.example/x)', '--x:url(https://t.example/x)', 'position:fixed',
		'background:URL(https://t.example/x)', 'background-image:-webkit-image-set("https://t.example/x" 1x)', 'background:url(/logout)', 'height:100vh', 'color:red;background:url(https://t.example/x'
	];
	for (const d of bad) {
		it(`removes ${d}`, () => {
			const esc = d.replace(/"/g, '&quot;');
			const re = /t\.example|url|image-set|expression|position|logout|vh|72l/i;
			expect(sanitizeMail(`<p style="${esc}">x</p>`, true).html).not.toMatch(re);
			expect(sanitizeMail(`<style>p{${d}}</style><p>x</p>`, true).html).not.toMatch(re);
		});
	}
	it('keeps the colour of a background shorthand with a picture', () => {
		expect(sanitizeMail('<p style="background:#123456 url(https://t.example/x) no-repeat">x</p>', true).html).toBe('<p style="background:#123456 no-repeat">x</p>');
	});
	it('drops @import, @font-face and style break-outs', () => {
		const { html } = sanitizeMail('<style>@import "https://t.example/a.css";@font-face{font-family:x;src:url(https://t.example/f)}.a{color:red}</style><style>.b{font-family:"</style><script>alert(1)</script>"}</style>', true);
		expect(html).toContain('.a{color:red}');
		expect(html).not.toMatch(/t\.example|@import|@font-face|<script|alert\(1\)<\/script/);
	});
	it('survives a huge number of unclosed openers', () => {
		const t = Date.now();
		sanitizeMail('<style>'.repeat(50_000) + '<!--'.repeat(50_000), true);
		expect(Date.now() - t).toBeLessThan(3000);
	});
});

describe('sanitizeMail selector and value breakouts', () => {
	const u = 'url(https://t.example/x)';
	const css = [
		`a"\n{}p{background:${u}}\n"{color:red}`, `a'\r{}p{background:${u}}\r'{color:red}`, `a"\f{}p{background:${u}}\f"{color:red}`,
		`@media screen{a"\n{}p{background:${u}}\n"{color:red}}`, `a[x="\n]{}p{background:${u}}\n"]{color:red}`,
		`a{font-family:"\n}p{background:${u}}\n"}`, `a{font-family:"x;}p{background:${u}}"}`, `a\\"{}p{background:${u}}\\"{color:red}`, `a:not(\n"){}p{background:${u}}"{color:red}`
	];
	for (const c of css) {
		it(`stays closed: ${JSON.stringify(c)}`, () => {
			expect(sanitizeMail(`<style>${c}</style><p>x</p>`, true).html).not.toMatch(/t\.example|url\(/);
		});
	}
	it('keeps ordinary selectors', () => {
		const sel = ['.a > .b, #c td:first-child', 'a[x-apple-data-detectors]', 'div[style*="margin: 16px 0"]', 'u + .body', '.sm\\:w-full', '*'];
		const { html } = sanitizeMail(`<style>${sel.map((x) => `${x}{color:red}`).join('')}</style>x`, true);
		for (const x of sel) expect(html).toContain(`${x}{color:red}`);
	});
	it('drops http(s) URLs without "//", which resolve to this app', () => {
		const { html } = sanitizeMail('<a href="https:/logout">a</a><a href="https:logout">b</a><img src="https:/inbox?x"><img src="http:\\\\inbox">', true);
		expect(html).not.toMatch(/href|<img|src=/);
	});
});
