import { describe, it, expect } from 'vitest';
import { generatePassword } from '../../src/lib/password';
import { checkPassword } from '../../src/lib/server/admin';

describe('generatePassword', () => {
	it('is 20 characters with upper, lower, digit and symbol', () => {
		for (let i = 0; i < 200; i++) {
			const p = generatePassword();
			expect(p).toHaveLength(20);
			expect(p).toMatch(/[A-Z]/);
			expect(p).toMatch(/[a-z]/);
			expect(p).toMatch(/[2-9]/);
			expect(p).toMatch(/[!@#$%^&*\-_=+?]/);
			expect(p).not.toMatch(/[O0Il1]/);
		}
	});
	it('is different every time', () => {
		const seen = new Set(Array.from({ length: 1000 }, () => generatePassword()));
		expect(seen.size).toBe(1000);
	});
	it('passes the server password rules', () => {
		const p = generatePassword();
		expect(checkPassword(p, p)).toBeNull();
	});
});
