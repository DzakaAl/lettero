import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ smtpFail: false, appendFail: false, sent: 0, appended: 0 }));
vi.mock('nodemailer', () => ({
	default: {
		createTransport: () => ({
			sendMail: async () => {
				if (h.smtpFail) throw new Error('smtp down');
				h.sent++;
			},
			close: () => {}
		})
	}
}));
vi.mock('../../src/lib/server/imap', () => ({
	endpoint: () => ({ smtp: { host: 'h', port: 1 }, imap: { host: 'h', port: 1 }, insecureTls: true }),
	appendSent: async () => {
		if (h.appendFail) throw Object.assign(new Error('x'), { responseText: '[OVERQUOTA] Quota exceeded' });
		h.appended++;
	}
}));
import { sendMail } from '../../src/lib/server/smtp';

const creds = { email: 'a@example.com', password: 'p' };
const msg = { to: ['b@example.com'], cc: [], bcc: [], subject: 's', text: 't', attachments: [] };
beforeEach(() => Object.assign(h, { smtpFail: false, appendFail: false, sent: 0, appended: 0 }));

describe('sendMail order of failures', () => {
	it('SMTP ok, Sent copy fails (quota): success without copy, retry is a no-op', async () => {
		h.appendFail = true;
		expect(await sendMail(creds, msg, 'k1')).toEqual({ stored: false });
		expect(await sendMail(creds, msg, 'k1')).toEqual({ stored: true });
		expect(h.sent).toBe(1);
	});
	it('SMTP fails: throws and the key is released so a retry sends', async () => {
		h.smtpFail = true;
		await expect(sendMail(creds, msg, 'k2')).rejects.toThrow();
		h.smtpFail = false;
		expect(await sendMail(creds, msg, 'k2')).toEqual({ stored: true });
		expect(h.sent).toBe(1);
		expect(h.appended).toBe(1);
	});
});
