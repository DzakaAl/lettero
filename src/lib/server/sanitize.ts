import sanitizeHtml from 'sanitize-html';
import { getConfig } from './config';
import { cleanInlineStyle, cleanStylesheet, extractStyles } from './mailcss';

function ownHost(): string {
	try {
		return new URL(getConfig().origin).host.toLowerCase();
	} catch {
		return '';
	}
}
/** Only absolute links to other hosts: nothing relative and nothing pointing at this app. */
function foreign(url: string, own: string, schemes: RegExp): boolean {
	const u = url.trim();
	if (!schemes.test(u)) return false;
	if (!/^https?:/i.test(u)) return true;
	// Without "//" ("https:/logout") browsers resolve the link against this app.
	if (!/^https?:\/\//i.test(u)) return false;
	try {
		return new URL(u).host.toLowerCase() !== own;
	} catch {
		return false;
	}
}

const TAGS = [
	'a', 'abbr', 'address', 'article', 'aside', 'b', 'big', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup',
	'dd', 'del', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr',
	'i', 'img', 'ins', 'kbd', 'li', 'main', 'mark', 'nav', 'ol', 'p', 'pre', 's', 'section', 'small', 'span', 'strike', 'strong', 'sub',
	'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'tt', 'u', 'ul', 'wbr'
];
const CELL = ['colspan', 'rowspan', 'valign', 'width', 'height', 'nowrap', 'bgcolor'];

/** Placeholder for an image that is not shown. It keeps the image's size so the layout stays as designed. */
function placeholder(attribs: Record<string, string>, fallback: string) {
	const px = (v: string | undefined) => (/^\s*\d+(\.\d+)?(px)?\s*$/i.test(v ?? '') ? parseFloat(v!) : null);
	const w = px(attribs.width);
	const h = px(attribs.height);
	// Tracking pixels and spacers: nothing to show.
	if ((w !== null && w <= 2) || (h !== null && h <= 2)) return { tagName: 'span', attribs: {}, text: '' };
	const size = [w !== null ? `width:${w}px` : /^\d+(\.\d+)?%$/.test(attribs.width ?? '') ? `width:${attribs.width}` : '', h !== null ? `height:${h}px` : ''];
	const style = [...size, attribs.style ?? ''].filter(Boolean).join(';');
	const text = attribs.alt || fallback;
	return { tagName: 'span', attribs: { class: 'blocked-img', ...(style ? { style } : {}), ...(text ? { title: text } : {}) }, text };
}

export function sanitizeMail(html: string, showImages: boolean): { html: string; hasRemoteImages: boolean } {
	let hasRemoteImages = false;
	const own = ownHost();
	const css = extractStyles(html).map(cleanStylesheet).join('');
	const out = sanitizeHtml(html, {
		allowedTags: TAGS,
		allowedAttributes: {
			a: ['href', 'title', 'target', 'rel', 'name'],
			img: ['src', 'alt', 'title', 'width', 'height', 'border', 'hspace', 'vspace'],
			td: CELL,
			th: CELL,
			tr: ['valign', 'height', 'bgcolor'],
			tbody: ['valign', 'bgcolor'],
			thead: ['valign', 'bgcolor'],
			tfoot: ['valign', 'bgcolor'],
			table: ['width', 'height', 'border', 'cellpadding', 'cellspacing', 'bgcolor'],
			col: ['span', 'width'],
			colgroup: ['span', 'width'],
			font: ['color', 'size', 'face'],
			hr: ['width', 'size', 'color', 'noshade'],
			ol: ['start', 'type'],
			ul: ['type'],
			li: ['value', 'type'],
			'*': ['style', 'dir', 'align', 'class', 'id', 'title']
		},
		// Styles go through cleanInlineStyle in the '*' transform below.
		parseStyleAttributes: false,
		nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'title', 'xml'],
		allowedSchemes: ['http', 'https', 'mailto', 'tel'],
		allowedSchemesByTag: { img: ['http', 'https', 'data'] },
		allowProtocolRelative: false,
		disallowedTagsMode: 'discard',
		transformTags: {
			// The mail's own <body> look (background, padding) moves to a wrapper.
			body: (tag, { bgcolor, text, ...rest }) => {
				const own = [bgcolor && `background-color:${bgcolor}`, text && `color:${text}`, rest.style].filter(Boolean).join(';');
				return { tagName: 'div', attribs: { ...rest, ...(own ? { style: own } : {}) } };
			},
			'*': (tag, attribs) => {
				if (attribs.style === undefined) return { tagName: tag, attribs };
				const { style, ...rest } = attribs;
				const clean = cleanInlineStyle(style);
				return { tagName: tag, attribs: clean ? { ...rest, style: clean } : rest };
			},
			a: (tag, attribs) => {
				const { href, ...rest } = attribs;
				const ok = href !== undefined && foreign(href, own, /^(https?|mailto|tel):/i);
				return { tagName: 'a', attribs: { ...rest, ...(ok ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}) } };
			},
			img: (tag, attribs) => {
				const src = attribs.src ?? '';
				if (/^https?:/i.test(src)) {
					if (!foreign(src, own, /^https?:/i)) return attribs.alt ? placeholder(attribs, '') : { tagName: 'span', attribs: {}, text: '' };
					hasRemoteImages = true;
					if (!showImages) return placeholder(attribs, 'Gambar');
					return { tagName: 'img', attribs };
				}
				if (/^data:/i.test(src)) return { tagName: 'img', attribs };
				return attribs.alt ? placeholder(attribs, '') : { tagName: 'span', attribs: {}, text: '' };
			}
		}
	});
	return { html: css ? `<style>${css}</style>${out}` : out, hasRemoteImages };
}
