const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export type Printable = { subject: string; rows: [label: string, value: string][]; html: string | null; text: string };

/** A standalone page for one message. m.html must already be sanitised; everything else is escaped here. */
export function printDocument(m: Printable, mailCss: string): string {
	const rows = m.rows.filter(([, v]) => v).map(([l, v]) => `<div><b>${esc(l)}:</b> ${esc(v)}</div>`);
	const auto = 'height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important';
	const head = `<div style="font:13px/1.5 Arial,Helvetica,sans-serif;color:#222;border-bottom:1px solid #999;padding-bottom:12px;margin-bottom:16px"><div style="font-size:20px;line-height:1.3;margin-bottom:8px">${esc(m.subject)}</div>${rows.join('')}</div>`;
	const body = m.html ?? `<div style="white-space:pre-wrap">${esc(m.text)}</div>`;
	return `<!doctype html><html style="${auto}"><head><meta charset="utf-8"><title>${esc(m.subject)}</title><style>${mailCss}body{margin:0}</style></head><body style="${auto}">${head}${body}</body></html>`;
}

/**
 * Prints the message from its own hidden frame: the app window is one screen high, so printing that cuts long mail.
 * The frame may open the print dialog (allow-modals) but, like the reader, runs no scripts.
 */
export function printMessage(m: Printable, mailCss: string) {
	document.getElementById('print-frame')?.remove();
	const f = document.createElement('iframe');
	f.id = 'print-frame';
	f.title = 'Cetak';
	f.setAttribute('sandbox', 'allow-same-origin allow-modals');
	f.setAttribute('aria-hidden', 'true');
	f.tabIndex = -1;
	f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
	f.addEventListener('load', () => {
		f.contentWindow?.focus();
		f.contentWindow?.print();
	});
	f.srcdoc = printDocument(m, mailCss);
	document.body.append(f);
}
