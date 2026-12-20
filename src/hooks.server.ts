import { redirect, error, type Handle, type HandleServerError, type ServerInit } from '@sveltejs/kit';
import { building } from '$app/env';
import { getConfig } from '#lib/server/config';
import { securityHeaders } from '#lib/server/headers';
import { getSession } from '#lib/server/session';
import { SESSION_COOKIE } from '#lib/server/auth';

const PUBLIC = ['/login'];

/** Fail loudly at start-up on a bad MAIL_BACKEND or missing env, not on the first request. */
export const init: ServerInit = () => {
	if (!building && process.env.NODE_ENV === 'production') getConfig();
};

export const handle: Handle = async ({ event, resolve }) => {
	const sid = event.cookies.get(SESSION_COOKIE) ?? null;
	const s = sid ? getSession(sid) : null;
	event.locals.sid = s ? sid : null;
	event.locals.user = s ? { email: s.email, isAdmin: s.isAdmin, mustChange: s.mustChange, previous: s.previous, expiresAt: s.expiresAt } : null;
	event.locals.creds = () => {
		if (!s) throw error(401, 'Tidak ada sesi');
		return { email: s.email, password: s.password() };
	};
	if (sid && !s) event.cookies.delete(SESSION_COOKIE, { path: '/' });

	// Unknown paths (route.id null) fall through to the plain 404 page, so probing reveals nothing.
	if (!s && event.route.id !== null && !PUBLIC.includes(event.url.pathname)) {
		redirect(303, '/login');
	}

	// Forced password change: nothing but Pengaturan and Keluar until it is done.
	if (s?.mustChange && event.route.id !== null && !['/pengaturan', '/logout'].includes(event.url.pathname)) {
		redirect(303, '/pengaturan?wajib=1');
	}

	// Theme from a plain (non-secret) cookie, applied server-side so there is no flash and no inline script.
	const theme = event.cookies.get('dm_theme') === 'dark' ? 'dark' : 'light';
	const response = await resolve(event, { transformPageChunk: ({ html }) => html.replace('%dm.theme%', theme) });
	for (const [k, v] of Object.entries(securityHeaders())) {
		// SvelteKit adds its own CSP (with script hashes); keep it.
		if (k === 'Content-Security-Policy' && response.headers.has(k)) continue;
		response.headers.set(k, v);
	}
	// Remote images only when the user asked for them on this page.
	if (event.url.searchParams.get('gambar') === '1') {
		const csp = response.headers.get('Content-Security-Policy');
		if (csp) response.headers.set('Content-Security-Policy', csp.replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https:"));
	}
	response.headers.delete('x-powered-by');
	response.headers.set('Cache-Control', 'no-store');
	return response;
};

export const handleError: HandleServerError = ({ error: e, status, event }) => {
	if (status === 404 || /^Not found/i.test((e as Error)?.message ?? '')) return { message: 'Tidak ditemukan' };
	// Never leak details; log only the error name.
	console.error('server error:', (e as Error)?.name ?? 'Error', (e as { code?: string })?.code ?? '-', event.route.id ?? '-', status);
	return { message: 'Terjadi kesalahan. Coba lagi.' };
};
