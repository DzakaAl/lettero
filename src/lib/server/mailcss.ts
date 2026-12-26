import postcss, { type AtRule, type ChildNode, type Container } from 'postcss';

/**
 * CSS allowlist for mail bodies, close to what Gmail keeps. The mail is shown in a script-less iframe, so the
 * remaining risk is CSS that loads something (tracking, requests to this app): no value may name a resource.
 */
const PROPS = new Set(
	`color opacity background background-color background-image background-position background-repeat background-size background-clip background-origin
	font font-family font-size font-style font-variant font-weight font-stretch line-height letter-spacing word-spacing
	text-align text-align-last text-decoration text-decoration-color text-decoration-line text-decoration-style text-decoration-thickness
	text-indent text-overflow text-shadow text-transform vertical-align white-space word-break word-wrap overflow-wrap hyphens direction unicode-bidi
	width min-width max-width height min-height max-height box-sizing box-shadow
	display visibility float clear overflow overflow-x overflow-y aspect-ratio object-fit object-position
	border-collapse border-spacing caption-side empty-cells table-layout list-style-type list-style-position
	flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap order gap row-gap column-gap
	align-content align-items align-self justify-content justify-items justify-self
	grid-template-columns grid-template-rows grid-column grid-row grid-auto-flow
	-webkit-text-size-adjust -ms-text-size-adjust text-size-adjust`.split(/\s+/)
);
const PROP_FAMILY = /^(margin|padding|border|outline)(-[a-z]+)*$/;
const FUNCS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'calc', 'min', 'max', 'clamp', 'repeat', 'minmax', 'linear-gradient', 'radial-gradient']);

/**
 * Browsers end a quoted string at a line break and postcss does not, so what postcss calls one selector or value
 * could be several rules to the browser. Text is written back only on one line, with closed quotes and brackets.
 */
function closed(text: string): boolean {
	const rest = text.replace(/"[^"]*"|'[^']*'/g, '');
	if (/["']/.test(rest)) return false;
	const stack: string[] = [];
	for (const c of rest) {
		if (c === '(') stack.push(')');
		else if (c === '[') stack.push(']');
		else if ((c === ')' || c === ']') && stack.pop() !== c) return false;
	}
	return stack.length === 0;
}
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The selector on one line, or null when it holds anything outside a plain selector. */
function cleanSelector(selector: string): string | null {
	const s = oneLine(selector);
	// Escaped punctuation as in ".sm\:w-full" is common; no other backslash is accepted.
	const plain = s.replace(/\\[:/.%!]/g, '_');
	return plain && s.length <= 2000 && /^[\w .#*,>+~:()\-[\]=^$|"']+$/.test(plain) && closed(plain) ? s : null;
}

/** The cleaned value, or null when the declaration must go. */
function cleanValue(prop: string, value: string): string | null {
	let v = value.replace(/\/\*[\s\S]*?\*\//g, ' ');
	// Backslashes could spell a forbidden function; "<" could close the style element.
	if (/[\\<{};@]/.test(v) || v.length > 1000) return null;
	// A background shorthand keeps its colour when only the picture is not allowed.
	if (prop === 'background') v = v.replace(/\burl\(\s*(?:"[^"]*"|'[^']*'|[^"'()]*)\s*\)/gi, ' ');
	for (const [, fn] of v.matchAll(/([\w-]*)\s*\(/g)) if (!FUNCS.has(fn.toLowerCase())) return null;
	// The iframe grows with its content, so viewport heights would feed back into themselves.
	if (/\d(vh|vmin|vmax|[sld]vh|vb)\b/i.test(v)) return null;
	v = oneLine(v);
	return v && closed(v) ? v : null;
}

function cleanDecl(prop: string, value: string, important: boolean): string | null {
	const p = prop.trim().toLowerCase();
	if (!PROPS.has(p) && !(PROP_FAMILY.test(p) && !p.includes('image'))) return null;
	const v = cleanValue(p, value);
	return v === null ? null : `${p}:${v}${important ? '!important' : ''}`;
}

function declarations(node: Container): string {
	const out: string[] = [];
	node.each((d) => {
		if (d.type !== 'decl') return;
		const c = cleanDecl(d.prop, d.value, !!d.important);
		if (c) out.push(c);
	});
	return out.join(';');
}

export function cleanInlineStyle(style: string): string {
	try {
		return declarations(postcss.parse(style));
	} catch {
		// Broken CSS: keep the declarations that can be read, as browsers do.
		return style
			.split(';')
			.map((part) => {
				const i = part.indexOf(':');
				if (i < 0) return null;
				const raw = part.slice(i + 1);
				return cleanDecl(part.slice(0, i), raw.replace(/!\s*important\s*$/i, ''), /!\s*important\s*$/i.test(raw));
			})
			.filter(Boolean)
			.join(';');
	}
}

function rules(nodes: ChildNode[] | undefined, depth = 0): string {
	let out = '';
	for (const n of nodes ?? []) {
		if (n.type === 'rule') {
			const body = declarations(n);
			const selector = cleanSelector(n.selector);
			if (body && selector) out += `${selector}{${body}}\n`;
		} else if (n.type === 'atrule' && depth < 3 && (n as AtRule).name.toLowerCase() === 'media') {
			const q = oneLine((n as AtRule).params);
			// Mail bodies are always on a white sheet, so dark variants would be unreadable.
			if (!/^[\w\s():,.\-/]*$/.test(q) || !closed(q) || /prefers-color-scheme/i.test(q)) continue;
			const inner = rules((n as AtRule).nodes, depth + 1);
			if (inner) out += `@media ${q}{${inner}}\n`;
		}
	}
	return out;
}

export function cleanStylesheet(css: string): string {
	try {
		return rules(postcss.parse(css.replace(/<!--|-->/g, ' ')).nodes);
	} catch {
		return '';
	}
}

/** Contents of all <style> elements outside comments (so Outlook-only blocks are skipped). Linear scan. */
export function extractStyles(html: string): string[] {
	const out: string[] = [];
	const open = /<!--|<style\b[^<>]*>/gi;
	const close = /<\/style\s*>/gi;
	let m: RegExpExecArray | null;
	while ((m = open.exec(html))) {
		if (m[0] === '<!--') {
			const end = html.indexOf('-->', m.index + 2);
			if (end < 0) break;
			open.lastIndex = end + 3;
		} else {
			close.lastIndex = open.lastIndex;
			const c = close.exec(html);
			if (!c) break;
			out.push(html.slice(open.lastIndex, c.index));
			open.lastIndex = close.lastIndex;
		}
	}
	return out;
}
