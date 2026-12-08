import { describe, expect, it } from 'vitest';
import { signWebhookPayload, verifyWebhookPayload } from './webhook-signature.util.js';

describe('webhook signature', () => {
  const body = JSON.stringify({ providerRef: 'mock_1', status: 'PAID' });
  const secret = 'test-secret';

  it('accepts a correctly signed payload', () => {
    const signature = signWebhookPayload(body, secret);
    expect(verifyWebhookPayload(body, signature, secret)).toBe(true);
  });

  it('rejects tampered body, wrong secret and garbage signatures', () => {
    const signature = signWebhookPayload(body, secret);
    expect(verifyWebhookPayload(`${body} `, signature, secret)).toBe(false);
    expect(verifyWebhookPayload(body, signature, 'other-secret')).toBe(false);
    expect(verifyWebhookPayload(body, 'not-hex', secret)).toBe(false);
    expect(verifyWebhookPayload(body, '', secret)).toBe(false);
  });
});
