import { redirect } from '@sveltejs/kit';
import { destroySession } from '#lib/server/session';
import { SESSION_COOKIE } from '#lib/server/auth';

export const POST = ({ locals, cookies }) => {
	if (locals.sid) destroySession(locals.sid);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	redirect(303, '/login');
};
