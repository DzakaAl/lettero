import { describe, it, expect, vi, beforeEach } from 'vitest';

const moveTo = vi.fn();
vi.mock('#lib/server/imap', () => ({ setSeen: vi.fn(), setFlagged: vi.fn(), moveTo, deleteForever: vi.fn() }));
vi.mock('#lib/server/listing', () => ({
	parseKeys: (v: FormDataEntryValue[]) => new Map([['inbox', v.map((x) => Number(String(x).split(':')[1]))]])
}));
vi.mock('#lib/server/guard', () => ({ mailOp: async (_e: unknown, fn: () => Promise<void>) => fn() }));

const { actions } = await import('../../src/routes/(mail)/[folder=folder]/+page.server');

function event(ke: string) {
	const body = new FormData();
	body.set('ke', ke);
	body.append('uid', 'inbox:5');
	const request = new Request('https://mail.example.com/inbox?/pindah', { method: 'POST', body });
	return { request, params: { folder: 'inbox' }, url: new URL(request.url), locals: { creds: () => ({ email: 'a@example.com', password: 'x' }) } } as never;
}

describe('pindah action', () => {
	beforeEach(() => moveTo.mockReset());

	it.each(['constructor', '__proto__', 'toString', 'draf', '', '../x'])('refuses target %j with 400 and moves nothing', async (ke) => {
		const res = (await actions.pindah(event(ke))) as { status: number; data: { error: string } };
		expect(res.status).toBe(400);
		expect(res.data.error).toBe('Folder tujuan tidak valid');
		expect(moveTo).not.toHaveBeenCalled();
	});

	it('moves to an allowed folder', async () => {
		await actions.pindah(event('spam'));
		expect(moveTo).toHaveBeenCalledWith(expect.anything(), 'inbox', [5], 'spam');
	});
});
