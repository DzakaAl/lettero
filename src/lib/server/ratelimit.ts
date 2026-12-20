type Entry = number[];

export class Limiter {
	private fails = new Map<string, Entry>();
	constructor(private now: () => number = Date.now) {}
	private prune(key: string, windowMs: number): Entry {
		const t = this.now();
		const e = (this.fails.get(key) ?? []).filter((x) => t - x < windowMs);
		if (e.length) this.fails.set(key, e);
		else this.fails.delete(key);
		return e;
	}
	/** true = allowed */
	check(key: string, max: number, windowMs: number): boolean {
		return this.prune(key, windowMs).length < max;
	}
	fail(key: string) {
		const e = this.fails.get(key) ?? [];
		e.push(this.now());
		this.fails.set(key, e);
	}
	reset(key: string) {
		this.fails.delete(key);
	}
	sweep(maxAgeMs = 3600_000) {
		for (const k of [...this.fails.keys()]) this.prune(k, maxAgeMs);
	}
}

export const limiter = new Limiter();
setInterval(() => limiter.sweep(), 10 * 60 * 1000).unref();
