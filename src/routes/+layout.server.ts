import { getConfig } from '#lib/server/config';

/** Mail domain for UI text (login hint, address suffix in Kelola akun). */
export const load = () => ({ domain: getConfig().domain });
