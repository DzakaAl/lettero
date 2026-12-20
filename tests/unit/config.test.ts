import { describe, it, expect } from 'vitest';
import { loadConfig } from '../../src/lib/server/config';

const base = {
	ORIGIN: 'https://mail.example.com',
	IMAP_HOST: 'h', IMAP_PORT: '993', SMTP_HOST: 'h', SMTP_PORT: '465',
	MAILU_API_URL: 'https://127.0.0.1:8444/api/v1', MAILU_API_HOST: 'h',
	MAILU_API_TOKEN: 't', MAIL_DOMAIN: 'example.com',
	SESSION_KEY: Buffer.alloc(32, 1).toString('base64')
};

describe('config', () => {
	it('throws on missing token', () => {
		expect(() => loadConfig({})).toThrow();
		const { MAILU_API_TOKEN, ...rest } = base;
		expect(() => loadConfig(rest)).toThrow('Missing env MAILU_API_TOKEN');
	});
	it('requires 32-byte key', () => {
		expect(() => loadConfig({ ...base, SESSION_KEY: Buffer.alloc(16).toString('base64') })).toThrow();
		expect(loadConfig(base).sessionKey.length).toBe(32);
	});
	it('MAIL_BACKEND defaults to mailu and then needs the Mailu env', () => {
		const c = loadConfig(base);
		expect(c.backend).toBe('mailu');
		expect(c.mailu?.token).toBe('t');
		expect(c.stalwart).toBeUndefined();
	});
	it('stalwart backend needs its own env, not the Mailu one', () => {
		const { MAILU_API_URL, MAILU_API_HOST, MAILU_API_TOKEN, ...rest } = base;
		void [MAILU_API_URL, MAILU_API_HOST, MAILU_API_TOKEN];
		expect(() => loadConfig({ ...rest, MAIL_BACKEND: 'stalwart' })).toThrow('Missing env STALWART_API_URL');
		const c = loadConfig({ ...rest, MAIL_BACKEND: 'stalwart', STALWART_API_URL: 'http://127.0.0.1:8080', STALWART_API_USER: 'Admin@example.com', STALWART_API_SECRET: 's' });
		expect(c.backend).toBe('stalwart');
		expect(c.stalwart).toEqual({ url: 'http://127.0.0.1:8080', user: 'admin@example.com', secret: 's' });
		expect(c.mailu).toBeUndefined();
		expect(c.dataDir).toBe('.data');
		expect(loadConfig({ ...rest, MAIL_BACKEND: 'stalwart', STALWART_API_URL: 'u', STALWART_API_USER: 'a', STALWART_API_SECRET: 's', DATA_DIR: '/var/lib/lettero' }).dataDir).toBe('/var/lib/lettero');
	});
	it('rejects an unknown MAIL_BACKEND with a clear message', () => {
		expect(() => loadConfig({ ...base, MAIL_BACKEND: 'postfix' })).toThrow('Invalid MAIL_BACKEND "postfix"');
		expect(loadConfig({ ...base, MAIL_BACKEND: '' }).backend).toBe('mailu');
	});
});
