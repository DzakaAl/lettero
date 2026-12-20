import { describe, it, expect } from 'vitest';
import { Limiter } from '../../src/lib/server/ratelimit';

describe('limiter', () => {
	it('blocks the 6th failure per key only, then unblocks', () => {
		let t = 0;
		const l = new Limiter(() => t);
		const W = 15 * 60_000;
		for (let i = 0; i < 5; i++) {
			expect(l.check('ip:1.2.3.4', 5, W)).toBe(true);
			l.fail('ip:1.2.3.4');
		}
		expect(l.check('ip:1.2.3.4', 5, W)).toBe(false);
		expect(l.check('ip:5.6.7.8', 5, W)).toBe(true);
		t += W + 1;
		expect(l.check('ip:1.2.3.4', 5, W)).toBe(true);
	});
	it('reset clears', () => {
		const l = new Limiter();
		for (let i = 0; i < 5; i++) l.fail('k');
		l.reset('k');
		expect(l.check('k', 5, 1000)).toBe(true);
	});
});
