import { describe, it, expect } from 'vitest';
import { toUserMessage, FULL } from '../../src/lib/server/errors';

describe('toUserMessage quota', () => {
	it('maps IMAP OVERQUOTA', () => expect(toUserMessage({ responseText: '[OVERQUOTA] Quota exceeded (mailbox for user is full)' })).toBe(FULL));
	it('maps SMTP 552', () => expect(toUserMessage({ responseCode: 552, message: 'Message rejected' })).toBe(FULL));
	it('maps Dovecot text', () => expect(toUserMessage({ message: 'Mailbox is full: 5.2.2' })).toBe(FULL));
	it('other errors stay generic', () => expect(toUserMessage(new Error('boom'))).toBe('Terjadi kesalahan. Coba lagi.'));
});
