export function fmtRelative(ts: number, now = Date.now()): string {
	const s = Math.max(0, Math.round((now - ts) / 1000));
	if (s < 60) return 'baru saja';
	if (s < 3600) return `${Math.floor(s / 60)} menit yang lalu`;
	if (s < 86400) return `${Math.floor(s / 3600)} jam yang lalu`;
	return `${Math.floor(s / 86400)} hari yang lalu`;
}
