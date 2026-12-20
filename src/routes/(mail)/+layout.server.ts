import { getUnreadCounts } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { ownQuota } from '#lib/server/quota';

export const load = async (event) => {
	const user = event.locals.user!;
	const [counts, quota] = await Promise.all([mailOp(event, () => getUnreadCounts(event.locals.creds())), ownQuota(user.email)]);
	return { user: { email: user.email, isAdmin: user.isAdmin }, counts, quota, previous: user.previous, expiresAt: user.expiresAt };
};
