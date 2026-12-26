import { describe, it, expect } from 'vitest';
import { printDocument } from '../../src/lib/print';

describe('printDocument', () => {
	it('escapes headers and plain text, skips empty rows', () => {
		const d = printDocument({ subject: '<script>1</script>', rows: [['Dari', '"A" <a@example.com>'], ['Cc', '']], html: null, text: 'a <b>x</b>\n& c' }, '');
		expect(d).not.toMatch(/<script|<b>x/);
		expect(d).toContain('&quot;A&quot; &lt;a@example.com&gt;');
		expect(d).toContain('a &lt;b&gt;x&lt;/b&gt;\n&amp; c');
		expect(d).not.toContain('Cc');
	});
	it('uses the HTML body as given', () => {
		expect(printDocument({ subject: 's', rows: [], html: '<p>hai</p>', text: '' }, '')).toContain('<p>hai</p>');
	});
});
