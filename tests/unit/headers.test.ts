import { describe, it, expect } from 'vitest';
import { securityHeaders } from '../../src/lib/server/headers';

describe('securityHeaders', () => {
	it('matches the spec', () => {
		expect(securityHeaders()).toEqual({
			'Content-Security-Policy':
				"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
			'X-Frame-Options': 'DENY',
			'Referrer-Policy': 'same-origin',
			'X-Content-Type-Options': 'nosniff',
			'Strict-Transport-Security': 'max-age=31536000'
		});
	});
});
