// Strong random password for new or reset mailboxes, generated in the browser with the Web Crypto RNG.
// 20 characters from 4 groups (about 128 bits), at least one of each group, no look-alike characters.
const GROUPS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*-_=+?'];
const ALL = GROUPS.join('');

function pick(set: string, rng: (n: number) => number): string {
	return set[rng(set.length)];
}

/** Uniform integer in [0, n) without modulo bias. */
export function cryptoInt(n: number): number {
	const buf = new Uint32Array(1);
	const limit = Math.floor(0x100000000 / n) * n;
	for (;;) {
		crypto.getRandomValues(buf);
		if (buf[0] < limit) return buf[0] % n;
	}
}

export function generatePassword(length = 20, rng: (n: number) => number = cryptoInt): string {
	const chars = GROUPS.map((g) => pick(g, rng));
	while (chars.length < length) chars.push(pick(ALL, rng));
	for (let i = chars.length - 1; i > 0; i--) {
		const j = rng(i + 1);
		[chars[i], chars[j]] = [chars[j], chars[i]];
	}
	return chars.join('');
}
