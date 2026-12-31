import { apiClient } from './client';
import { cleanParams } from './products';
import type { CheckoutRequest, CheckoutResult, OrderDetail, OrderStatus, OrderSummary, Page, PaymentScenario } from './types';

export const ordersApi = {
  /**
   * The Idempotency-Key header makes a retry of the SAME logical checkout safe: the backend returns the original
   * order instead of creating a second one. Callers decide when a key is reused (see utils/checkoutAttempt.ts).
   */
  checkout: (body: CheckoutRequest, idempotencyKey: string): Promise<CheckoutResult> =>
    apiClient
      .post<OrderDetail>('/api/checkout', body, { headers: { 'Idempotency-Key': idempotencyKey } })
      .then((r) => ({ order: r.data, replayed: r.headers['idempotent-replay'] === 'true' })),
  list: (params: { status?: OrderStatus; page?: number; size?: number }) =>
    apiClient.get<Page<OrderSummary>>('/api/orders', { params: cleanParams(params) }).then((r) => r.data),
  get: (id: number) => apiClient.get<OrderDetail>(`/api/orders/${id}`).then((r) => r.data),
  pay: (id: number, scenario: PaymentScenario) => apiClient.post<OrderDetail>(`/api/orders/${id}/pay`, { scenario }).then((r) => r.data),
  cancel: (id: number) => apiClient.post<OrderDetail>(`/api/orders/${id}/cancel`).then((r) => r.data),
};
