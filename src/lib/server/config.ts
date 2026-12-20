export type Backend = 'mailu' | 'stalwart';

export type Config = {
	origin: string;
	imap: { host: string; port: number };
	smtp: { host: string; port: number };
	/** Which account backend answers admin questions. Missing = 'mailu' (older tests and configs). */
	backend?: Backend;
	/** Only set when backend is 'mailu'. */
	mailu?: { url: string; host: string; token: string };
	/** Only set when backend is 'stalwart'. Basic auth against the JMAP management API. */
	stalwart?: { url: string; user: string; secret: string };
	/** Directory for the app's own small state files (must-change flags, forwards, notes). */
	dataDir?: string;
	sessionKey: Buffer;
	domain: string;
};

function need(env: Record<string, string | undefined>, name: string): string {
	const v = env[name];
	if (!v) throw new Error(`Missing env ${name}`);
	return v;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
	const backend = (env.MAIL_BACKEND?.trim() || 'mailu') as Backend;
	if (backend !== 'mailu' && backend !== 'stalwart') throw new Error(`Invalid MAIL_BACKEND "${env.MAIL_BACKEND}": use "mailu" or "stalwart"`);
	const sessionKey = Buffer.from(need(env, 'SESSION_KEY'), 'base64');
	if (sessionKey.length !== 32) throw new Error('SESSION_KEY must decode to 32 bytes');
	return {
		origin: need(env, 'ORIGIN'),
		imap: { host: need(env, 'IMAP_HOST'), port: Number(need(env, 'IMAP_PORT')) },
		smtp: { host: need(env, 'SMTP_HOST'), port: Number(need(env, 'SMTP_PORT')) },
		backend,
		...(backend === 'mailu'
			? { mailu: { url: need(env, 'MAILU_API_URL'), host: need(env, 'MAILU_API_HOST'), token: need(env, 'MAILU_API_TOKEN') } }
			: { stalwart: { url: need(env, 'STALWART_API_URL'), user: need(env, 'STALWART_API_USER').toLowerCase(), secret: need(env, 'STALWART_API_SECRET') } }),
		dataDir: env.DATA_DIR || '.data',
		sessionKey,
		domain: need(env, 'MAIL_DOMAIN').toLowerCase()
	};
}

let cached: Config | null = null;
/** Lazy so that build and tests do not need the env. */
export function getConfig(): Config {
	if (!cached) cached = loadConfig(process.env);
	return cached;
}
export function setConfigForTest(c: Config | null) {
	cached = c;
}
