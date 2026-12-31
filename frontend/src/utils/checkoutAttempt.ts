/**
 * Idempotency-key bookkeeping for checkout.
 *
 * One "logical checkout attempt" = one key. The key is
 *  - REUSED when the user retries the same submission (network error, timeout, double click, page reload),
 *    because the backend then returns the original order instead of creating another;
 *  - REPLACED only for a genuinely new attempt: when the checkout details changed (the backend would answer
 *    422 IDEMPOTENCY_KEY_REUSED for a different payload) or after the order was created successfully.
 * The key is not a secret; it is kept in sessionStorage so a reload in the middle of an uncertain request still reuses it.
 */
interface StoredAttempt { key: string; fingerprint: string }

const storageKey = (userId: number) => `orderflow.checkoutAttempt.${userId}`;

export function newKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function fingerprintOf(details: { shippingName: string; shippingAddress: string }): string {
  return `${details.shippingName.trim()}\n${details.shippingAddress.trim()}`;
}

function read(userId: number): StoredAttempt | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(userId));
    return raw ? (JSON.parse(raw) as StoredAttempt) : null;
  } catch { return null; }
}

/** Returns the key to send for these details, creating (and remembering) a new one only if needed. */
export function keyForAttempt(userId: number, details: { shippingName: string; shippingAddress: string }): string {
  const fingerprint = fingerprintOf(details);
  const existing = read(userId);
  if (existing && existing.fingerprint === fingerprint) return existing.key;
  const attempt: StoredAttempt = { key: newKey(), fingerprint };
  try { window.sessionStorage.setItem(storageKey(userId), JSON.stringify(attempt)); } catch { /* still works for this call */ }
  return attempt.key;
}

/** Call when the attempt is finished for good (order created) or must not be retried with the same key. */
export function finishAttempt(userId: number): void {
  try { window.sessionStorage.removeItem(storageKey(userId)); } catch { /* ignore */ }
}
