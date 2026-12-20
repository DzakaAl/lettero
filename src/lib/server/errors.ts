export class UserError extends Error {}

export const FULL = 'Penyimpanan penuh. Hapus beberapa email lalu coba lagi.';

export function toUserMessage(err: unknown): string {
	if (err instanceof UserError) return err.message;
	const e = err as { authenticationFailed?: boolean; responseText?: string; code?: string; message?: string } | null;
	if (e?.authenticationFailed || e?.code === 'EAUTH' || /AUTHENTICATIONFAILED|Invalid credentials/i.test(e?.responseText ?? e?.message ?? ''))
		return 'Email atau password salah';
	if (['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'EHOSTUNREACH', 'ESOCKET', 'ECONNECTION', 'NoConnection'].includes(e?.code ?? ''))
		return 'Server email sedang tidak bisa dihubungi. Coba lagi nanti.';
	const rc = (err as { responseCode?: number | string } | null)?.responseCode;
	if (String(rc) === '552' || /OVERQUOTA|over ?quota|quota (is )?exceeded|mailbox is full|insufficient storage|\b5\.2\.2\b|\b4\.2\.2\b/i.test(`${e?.responseText ?? ''} ${e?.message ?? ''} ${(err as { response?: string } | null)?.response ?? ''}`))
		return FULL;
	return 'Terjadi kesalahan. Coba lagi.';
}

export function isAuthError(err: unknown): boolean {
	return toUserMessage(err) === 'Email atau password salah';
}
