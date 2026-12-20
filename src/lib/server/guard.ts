import { redirect, type RequestEvent } from '@sveltejs/kit';
import { destroySession } from './session';
import { isAuthError } from './errors';
import { SESSION_COOKIE } from './auth';

/** Run a mail operation; on IMAP auth failure end the session and send to login. */
export async function mailOp<T>(event: RequestEvent, fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (e) {
		if (isAuthError(e)) {
			if (event.locals.sid) destroySession(event.locals.sid);
			event.cookies.delete(SESSION_COOKIE, { path: '/' });
			redirect(303, '/login?pesan=sesi');
		}
		throw e;
	}
}
