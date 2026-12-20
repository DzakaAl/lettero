export function fmtBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1048576) return `${Math.round(n / 1024)} KB`;
	if (n < 1024 ** 3) return `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',')} MB`;
	return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
}
