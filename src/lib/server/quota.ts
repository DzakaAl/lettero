import { getUser } from './backend';

const cache = new Map<string, { at: number; v: { used: number; quota: number } | null }>();

/** Own storage numbers for the sidebar meter; cached for 60 s, soft-fails to null. */
export async function ownQuota(email: string): Promise<{ used: number; quota: number } | null> {
	const hit = cache.get(email);
	if (hit && Date.now() - hit.at < 60_000) return hit.v;
	let v: { used: number; quota: number } | null = null;
	try {
		const u = await getUser(email);
		if (u) v = { used: u.quota_bytes_used ?? 0, quota: u.quota_bytes ?? 0 };
	} catch {
		v = null;
	}
	cache.set(email, { at: Date.now(), v });
	return v;
}
