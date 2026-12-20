import sanitizeHtml from 'sanitize-html';
import { getConfig } from './config';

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
	try {
		return new URL(u).host.toLowerCase() !== own;
	} catch {
		return false;
	}
}

const TAGS = [
	'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup',
	'dd', 'div', 'dl', 'dt', 'em', 'font', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img',
	'li', 'ol', 'p', 'pre', 's', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table',
	'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul'
];

export function sanitizeMail(html: string, showImages: boolean): { html: string; hasRemoteImages: boolean } {
	let hasRemoteImages = false;
	const own = ownHost();
	const out = sanitizeHtml(html, {
		allowedTags: TAGS,
		allowedAttributes: {
			a: ['href', 'title', 'target', 'rel'],
			img: ['src', 'alt', 'title', 'width', 'height'],
			td: ['colspan', 'rowspan', 'align', 'valign', 'width', 'height'],
			th: ['colspan', 'rowspan', 'align', 'valign', 'width', 'height'],
			table: ['width', 'align', 'border', 'cellpadding', 'cellspacing'],
			font: ['color', 'size'],
			span: ['class'],
			'*': ['style', 'dir', 'align']
		},
		allowedStyles: {
			'*': {
				color: [/^[#\w(),.\s%-]+$/],
				'background-color': [/^[#\w(),.\s%-]+$/],
				'text-align': [/^(left|right|center|justify)$/],
				'font-weight': [/^(bold|normal|\d{3})$/],
				'font-style': [/^(italic|normal)$/],
				'text-decoration': [/^(none|underline|line-through)$/],
				'font-size': [/^[\d.]+(px|pt|em|rem|%)$/],
				width: [/^[\d.]+(px|%)$/],
				'max-width': [/^[\d.]+(px|%)$/],
				height: [/^[\d.]+(px|%)$/]
			}
		},
		allowedSchemes: ['http', 'https', 'mailto', 'tel'],
		allowedSchemesByTag: { img: ['http', 'https', 'data'] },
		allowProtocolRelative: false,
		disallowedTagsMode: 'discard',
		transformTags: {
			a: (tag, attribs) => {
				const { href, ...rest } = attribs;
				const ok = href !== undefined && foreign(href, own, /^(https?|mailto|tel):/i);
				return { tagName: 'a', attribs: { ...rest, ...(ok ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}) } };
			},
			img: (tag, attribs) => {
				const src = attribs.src ?? '';
				if (/^https?:/i.test(src)) {
					if (!foreign(src, own, /^https?:/i)) return attribs.alt ? { tagName: 'span', attribs: { class: 'blocked-img' }, text: attribs.alt } : { tagName: 'span', attribs: {}, text: '' };
					hasRemoteImages = true;
					if (!showImages) return { tagName: 'span', attribs: { class: 'blocked-img' }, text: attribs.alt || 'Gambar' };
					return { tagName: 'img', attribs };
				}
				if (/^data:/i.test(src)) return { tagName: 'img', attribs };
				return attribs.alt ? { tagName: 'span', attribs: { class: 'blocked-img' }, text: attribs.alt } : { tagName: 'span', attribs: {}, text: '' };
			}
		}
	});
	return { html: out, hasRemoteImages };
}
