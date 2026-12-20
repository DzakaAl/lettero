import { getUnreadCounts, getLabelCounts } from '#lib/server/imap';
import { mailOp } from '#lib/server/guard';
import { ownQuota } from '#lib/server/quota';
import { getLabels, isStalwart } from '#lib/server/backend';

export const load = async (event) => {
	const user = event.locals.user!;
	const names = (await getLabels(user.email).catch(() => [])).map((l) => l.name);
	const [counts, quota, labelCounts] = await Promise.all([mailOp(event, () => getUnreadCounts(event.locals.creds())), ownQuota(user.email), names.length ? mailOp(event, () => getLabelCounts(event.locals.creds(), names)).catch(() => ({}) as Record<string, number>) : Promise.resolve({} as Record<string, number>)]);
	const labels = names.map((name) => ({ name, unread: labelCounts[name] ?? 0 }));
	return { user: { email: user.email, isAdmin: user.isAdmin }, counts, quota, labels, labelsOn: isStalwart(), previous: user.previous, expiresAt: user.expiresAt };
};
