import { SESSION_MS } from '#lib/server/session';
import { fail, redirect } from '@sveltejs/kit';
import { attemptLogin, clientIp, SESSION_COOKIE } from '#lib/server/auth';

export const load = ({ locals, url }) => {
	if (locals.user) redirect(303, '/inbox');
	return { sesi: url.searchParams.get('pesan') === 'sesi' };
};

export const actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const f = await request.formData();
		const email = String(f.get('email') ?? '');
		const password = String(f.get('password') ?? '');
		const ip = clientIp(getClientAddress(), request.headers.get('x-real-ip'));
		const r = await attemptLogin({ email, password, ip });
		if (!r.ok) return fail(400, { error: r.error, email });
		cookies.set(SESSION_COOKIE, r.sid, { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: SESSION_MS / 1000 });
		redirect(303, '/inbox');
	}
};
