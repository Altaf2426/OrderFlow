import { describe, expect, it } from 'vitest';
import { finishAttempt, keyForAttempt } from '../utils/checkoutAttempt';

const details = { shippingName: 'Casey', shippingAddress: '1 Test Street, Testville' };

describe('checkout idempotency key lifecycle', () => {
  it('reuses the key for retries of the same attempt (same details)', () => {
    const first = keyForAttempt(5, details);
    expect(keyForAttempt(5, details)).toBe(first);
    expect(keyForAttempt(5, { ...details, shippingName: '  Casey ' })).toBe(first);   // whitespace is not a new attempt
  });

  it('creates a new key when the details change (a genuinely new attempt)', () => {
    const first = keyForAttempt(5, details);
    expect(keyForAttempt(5, { ...details, shippingAddress: 'Somewhere else 9' })).not.toBe(first);
  });

  it('creates a new key after the attempt finished', () => {
    const first = keyForAttempt(5, details);
    finishAttempt(5);
    expect(keyForAttempt(5, details)).not.toBe(first);
  });

  it('keeps keys separate per user and produces backend-valid keys', () => {
    expect(keyForAttempt(1, details)).not.toBe(keyForAttempt(2, details));
    expect(keyForAttempt(1, details)).toMatch(/^[A-Za-z0-9_-]{8,100}$/);          // same rule the backend enforces
  });
});
