// TEST-ONLY data. These objects exist solely to feed unit tests; the running application never imports this file.
import type { AdminProduct, AppConfig, Cart, CartItem, OrderDetail, OrderSummary, Page, Product, User } from '../api/types';

export const customer: User = { id: 2, email: 'casey@example.com', fullName: 'Casey Customer', role: 'CUSTOMER' };
export const admin: User = { id: 1, email: 'ada@example.com', fullName: 'Ada Admin', role: 'ADMIN' };

export const page = <T,>(content: T[], extra: Partial<Page<T>> = {}): Page<T> => ({
  content, page: 0, size: 12, totalElements: content.length, totalPages: 1, first: true, last: true, ...extra,
});

export const product = (over: Partial<Product> = {}): Product => ({
  id: 1, sku: 'HM-LP-010', name: 'Ceramic Desk Lamp', description: 'Warm dimmable LED lamp.', category: 'Home', price: 42,
  active: true, availableQuantity: 18, availability: 'IN_STOCK', createdAt: '2026-10-01T10:00:00Z', ...over,
});

export const adminProduct = (over: Partial<AdminProduct> = {}): AdminProduct => ({
  ...product(), onHandQuantity: 20, reservedQuantity: 2, version: 3, ...over,
});

export const cartItem = (over: Partial<CartItem> = {}): CartItem => ({
  productId: 1, sku: 'HM-LP-010', name: 'Ceramic Desk Lamp', unitPrice: 42, quantity: 2, lineTotal: 84,
  availableQuantity: 18, active: true, issue: null, ...over,
});

export const cart = (items: CartItem[] = [cartItem()]): Cart => ({
  items,
  totalQuantity: items.reduce((n, i) => n + i.quantity, 0),
  estimatedTotal: items.reduce((n, i) => n + i.lineTotal, 0),
  hasIssues: items.some((i) => i.issue !== null),
});

export const order = (over: Partial<OrderDetail> = {}): OrderDetail => ({
  id: 7, reference: 'OF-20261031-K7M2QX', status: 'PENDING_PAYMENT', totalAmount: 84,
  customerEmail: customer.email, customerName: customer.fullName, createdAt: '2026-10-31T10:00:00Z',
  canPay: true, canCancel: true, updatedAt: '2026-10-31T10:00:00Z', reservationExpiresAt: '2026-10-31T10:30:00Z',
  shippingName: 'Casey Customer', shippingAddress: '1 Test Street\nTestville',
  items: [{ productId: 1, sku: 'HM-LP-010', name: 'Ceramic Desk Lamp', unitPrice: 42, quantity: 2, lineTotal: 84 }],
  payment: null,
  history: [{ fromStatus: null, toStatus: 'PENDING_PAYMENT', actor: 'CUSTOMER', note: 'Order placed; stock reserved', changedAt: '2026-10-31T10:00:00Z' }],
  ...over,
});

export const paidOrder = (): OrderDetail => order({
  status: 'PAID', canPay: false, canCancel: true, reservationExpiresAt: null,
  payment: { status: 'SUCCEEDED', attempts: 1, failureReason: null, providerReference: 'SIM-AB12CD34', simulated: true },
});

export const failedOrder = (attempts = 1): OrderDetail => order({
  status: 'PAYMENT_FAILED', canPay: true, canCancel: true,
  payment: { status: 'FAILED', attempts, failureReason: 'Simulated decline: insufficient funds', providerReference: 'SIM-FFFF0000', simulated: true },
});

export const summary = (over: Partial<OrderSummary> = {}): OrderSummary => {
  const { items: _i, payment: _p, history: _h, updatedAt: _u, reservationExpiresAt: _r, shippingName: _n, shippingAddress: _a, ...s } = order();
  return { ...s, itemCount: 2, ...over };
};

/** Shape of GET /api/config as served by the backend defaults. */
export const testConfig: AppConfig = {
  currency: 'USD', locale: 'en-US', paymentSimulated: true,
  defaultPageSize: 12, ordersPageSize: 10, adminPageSize: 15,
  maxLineQuantity: 99, lowStockThreshold: 5, reservationTtlMinutes: 30,
  orderStatuses: ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
  paymentScenarios: [
    { value: 'APPROVE', label: 'Approve', description: 'The simulated gateway accepts the payment.' },
    { value: 'DECLINE', label: 'Decline', description: 'The simulated gateway rejects it, so you can try the retry flow.' },
    { value: 'RANDOM', label: 'Random', description: 'About 7 in 10 attempts succeed.' },
  ],
  catalogueSorts: [
    { value: 'name_asc', label: 'Name A–Z', description: null }, { value: 'name_desc', label: 'Name Z–A', description: null },
    { value: 'price_asc', label: 'Price, low to high', description: null }, { value: 'price_desc', label: 'Price, high to low', description: null },
    { value: 'newest', label: 'Newest first', description: null },
  ],
  adminProductSorts: [
    { value: 'name_asc', label: 'Name A–Z', description: null }, { value: 'stock_asc', label: 'Lowest stock first', description: null },
    { value: 'price_desc', label: 'Price, high to low', description: null }, { value: 'newest', label: 'Newest first', description: null },
  ],
};

/** Tests can change what /api/config returns (or make it fail) for one test; reset in setup.ts. */
export const configOverride: { value: AppConfig | null; error: Error | null } = { value: null, error: null };
