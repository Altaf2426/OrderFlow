import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, setUnauthorizedHandler } from '../api/client';
import { ApiError, normalizeError, stockProblems } from '../api/errors';
import { tokenStorage } from '../auth/tokenStorage';

type Adapter = NonNullable<typeof apiClient.defaults.adapter>;
const originalAdapter = apiClient.defaults.adapter;

/** A fake transport: answers every request with the given status/body (or no response at all for a network failure). */
function respondWith(status: number | 'network', data: unknown = {}) {
  const calls: InternalAxiosRequestConfig[] = [];
  const adapter = (async (config: InternalAxiosRequestConfig) => {
    calls.push(config);
    if (status === 'network') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    const response = { data, status, statusText: '', headers: {}, config };
    if (status >= 400) throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', config, null, response);
    return response;
  }) as Adapter;
  apiClient.defaults.adapter = adapter;
  return calls;
}

const apiBody = (status: number, code: string, message: string, extra: object = {}) => ({ timestamp: 'x', status, code, message, path: '/x', ...extra });

describe('api client', () => {
  const onUnauthorized = vi.fn();
  beforeEach(() => { onUnauthorized.mockReset(); setUnauthorizedHandler(onUnauthorized); });
  afterEach(() => { apiClient.defaults.adapter = originalAdapter; setUnauthorizedHandler(null); });

  it('sends the bearer token when one is stored', async () => {
    tokenStorage.set('abc.def.ghi');
    const calls = respondWith(200, { ok: true });
    await apiClient.get('/api/cart');
    expect(calls[0]?.headers.get('Authorization')).toBe('Bearer abc.def.ghi');
  });

  it('sends no Authorization header when signed out', async () => {
    const calls = respondWith(200, []);
    await apiClient.get('/api/products');
    expect(calls[0]?.headers.get('Authorization')).toBeFalsy();
  });

  it('401 with a token: logs out exactly once and never retries the request', async () => {
    tokenStorage.set('expired-token');
    const calls = respondWith(401, apiBody(401, 'UNAUTHORIZED', 'Authentication is required or your session has expired.'));
    await expect(apiClient.post('/api/checkout', {})).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);                       // no automatic retry of a non-idempotent POST
  });

  it('401 from the login endpoint means wrong credentials, not an expired session', async () => {
    tokenStorage.set('some-token');
    respondWith(401, apiBody(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.'));
    await expect(apiClient.post('/api/auth/login', {})).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('403 is surfaced as forbidden without logging the user out', async () => {
    tokenStorage.set('customer-token');
    respondWith(403, apiBody(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
    const err = await apiClient.get('/api/admin/stats').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).isForbidden).toBe(true);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('network outage becomes a friendly NETWORK_ERROR', async () => {
    respondWith('network');
    const err = (await apiClient.get('/api/products').catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('NETWORK_ERROR');
    expect(err.isNetwork).toBe(true);
    expect(err.message).toMatch(/can’t reach the server/i);
  });

  it('5xx never exposes backend internals', async () => {
    respondWith(500, { message: 'org.postgresql.util.PSQLException: relation "orders" does not exist\n\tat com.orderflow...', code: 'INTERNAL_ERROR' });
    const err = (await apiClient.get('/api/orders').catch((e: unknown) => e)) as ApiError;
    expect(err.isServer).toBe(true);
    expect(err.message).not.toMatch(/postgres|PSQL|orderflow|relation/i);
  });

  it('a malformed (non-JSON) error body is handled safely', async () => {
    respondWith(400, '<html><body>Bad gateway page</body></html>');
    const err = (await apiClient.get('/api/products').catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('MALFORMED_RESPONSE');
    expect(err.message).not.toMatch(/html/i);
  });
});

describe('normalizeError', () => {
  it('keeps backend code, message, field errors and details for 4xx', () => {
    const config = { headers: {} } as InternalAxiosRequestConfig;
    const body = apiBody(400, 'VALIDATION_FAILED', 'One or more fields are invalid.', { fieldErrors: [{ field: 'email', message: 'must be a well-formed email address' }, { nope: 1 }] });
    const axiosErr = new AxiosError('x', 'ERR_BAD_REQUEST', config, null, { data: body, status: 400, statusText: '', headers: {}, config });
    const err = normalizeError(axiosErr);
    expect(err.code).toBe('VALIDATION_FAILED');
    expect(err.fieldErrors).toEqual([{ field: 'email', message: 'must be a well-formed email address' }]);
  });

  it('extracts stock problems from checkout conflicts', () => {
    const err = new ApiError({ status: 409, code: 'INSUFFICIENT_STOCK', message: 'm', details: { items: [{ productId: 4, name: 'Lamp', requested: 3, available: 1, reason: 'INSUFFICIENT_STOCK' }, 'junk'] } });
    expect(stockProblems(err)).toEqual([{ productId: 4, name: 'Lamp', requested: 3, available: 1, reason: 'INSUFFICIENT_STOCK' }]);
  });

  it('turns unknown throwables into a generic ApiError', () => {
    expect(normalizeError(new TypeError('boom')).code).toBe('UNKNOWN');
  });
});
