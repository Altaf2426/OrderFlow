#!/usr/bin/env node
/**
 * End-to-end smoke test against a RUNNING OrderFlow backend (no dependencies, Node 18+).
 *
 *   node scripts/e2e-smoke.mjs                       # http://localhost:8080, seeded admin account
 *   API_BASE_URL=http://localhost:8080 ADMIN_EMAIL=admin@orderflow.local ADMIN_PASSWORD='Admin123!' node scripts/e2e-smoke.mjs
 *
 * It follows the real customer journey (register -> login -> browse -> cart -> checkout -> idempotent retry -> declined
 * payment -> retry -> paid) and the admin journey (stock check -> ship), then proves the guard rails (403, 401, stock limits,
 * cancel-after-ship). Nothing is mocked: every line below is a real HTTP call. It creates a fresh customer each run.
 */
const BASE = (process.env.API_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@orderflow.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';

let passed = 0;
const failures = [];
const ctx = {};

async function call(method, path, { token, body, headers } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

function expect(cond, message) { if (!cond) throw new Error(message); }
function expectStatus(res, status, what) {
  expect(res.status === status, `${what}: expected HTTP ${status}, got ${res.status} ${JSON.stringify(res.data)?.slice(0, 300)}`);
}

async function step(name, fn) {
  try { await fn(); passed += 1; console.log(`  PASS  ${name}`); }
  catch (e) { failures.push(`${name}: ${e.message}`); console.log(`  FAIL  ${name}\n        ${e.message}`); throw new Error('stop'); }
}

const stamp = Date.now();
const email = `e2e.${stamp}@example.com`;
const password = 'E2ePassw0rd!';

async function main() {
  console.log(`OrderFlow end-to-end smoke test -> ${BASE}\n`);

  await step('backend is up and serves its public configuration', async () => {
    const r = await call('GET', '/api/config');
    expectStatus(r, 200, 'GET /api/config');
    expect(r.data.orderStatuses?.includes('PENDING_PAYMENT'), 'config has no order statuses');
    expect(r.data.paymentSimulated === true, 'payments should be simulated');
    ctx.config = r.data;
  });

  await step('register a new customer (public endpoint) and receive a JWT', async () => {
    const r = await call('POST', '/api/auth/register', { body: { email, password, fullName: 'E2E Customer' } });
    expectStatus(r, 201, 'register');
    expect(r.data.user.role === 'CUSTOMER', 'new accounts must be CUSTOMER');
    expect(r.data.accessToken, 'no accessToken');
  });

  await step('duplicate registration is rejected with EMAIL_TAKEN', async () => {
    const r = await call('POST', '/api/auth/register', { body: { email, password, fullName: 'Again' } });
    expectStatus(r, 409, 'duplicate register');
    expect(r.data.code === 'EMAIL_TAKEN', `code was ${r.data.code}`);
  });

  await step('wrong password is rejected, correct password logs in', async () => {
    const bad = await call('POST', '/api/auth/login', { body: { email, password: 'wrong-pass1' } });
    expectStatus(bad, 401, 'bad login');
    const ok = await call('POST', '/api/auth/login', { body: { email, password } });
    expectStatus(ok, 200, 'login');
    ctx.token = ok.data.accessToken;
    const me = await call('GET', '/api/auth/me', { token: ctx.token });
    expectStatus(me, 200, 'me');
    expect(me.data.email === email, 'me returned a different user');
  });

  await step('protected endpoints need a token; admin endpoints need the ADMIN role', async () => {
    expectStatus(await call('GET', '/api/cart'), 401, 'cart without token');
    expectStatus(await call('GET', '/api/admin/stats', { token: ctx.token }), 403, 'customer on admin endpoint');
  });

  await step('browse the catalogue (search, categories, pagination) without logging in', async () => {
    const list = await call('GET', `/api/products?size=${ctx.config.defaultPageSize}`);
    expectStatus(list, 200, 'list products');
    expect(list.data.totalElements > 0, 'catalogue is empty: start the backend with SEED_ENABLED=true or create products as admin');
    const cats = await call('GET', '/api/products/categories');
    expectStatus(cats, 200, 'categories');
    ctx.product = list.data.content.find((p) => p.active && p.availableQuantity >= 4);
    expect(ctx.product, 'no active product with at least 4 units available');
    const search = await call('GET', `/api/products?q=${encodeURIComponent(ctx.product.name.split(' ')[0])}`);
    expect(search.data.content.some((p) => p.id === ctx.product.id), 'search did not find the product');
    ctx.startAvailable = ctx.product.availableQuantity;
  });

  await step('cart: add, quantity update, and stock limit is enforced', async () => {
    const add = await call('POST', '/api/cart/items', { token: ctx.token, body: { productId: ctx.product.id, quantity: 1 } });
    expectStatus(add, 200, 'add to cart');
    const upd = await call('PUT', `/api/cart/items/${ctx.product.id}`, { token: ctx.token, body: { quantity: 2 } });
    expectStatus(upd, 200, 'update quantity');
    expect(upd.data.items[0].quantity === 2 && upd.data.totalQuantity === 2, 'cart did not show quantity 2');
    const tooMany = await call('PUT', `/api/cart/items/${ctx.product.id}`, { token: ctx.token, body: { quantity: Math.min(ctx.config.maxLineQuantity, ctx.startAvailable + 1) } });
    if (ctx.startAvailable + 1 <= ctx.config.maxLineQuantity) {
      expectStatus(tooMany, 409, 'over-stock quantity');
      expect(tooMany.data.code === 'INSUFFICIENT_STOCK', `code was ${tooMany.data.code}`);
    }
  });

  await step('checkout creates a PENDING_PAYMENT order and reserves stock', async () => {
    ctx.key = `e2e-${stamp}-${Math.random().toString(36).slice(2, 10)}`;
    ctx.ship = { shippingName: 'E2E Customer', shippingAddress: '1 Test Street, Testville, 12345' };
    const r = await call('POST', '/api/checkout', { token: ctx.token, body: ctx.ship, headers: { 'Idempotency-Key': ctx.key } });
    expectStatus(r, 201, 'checkout');
    expect(r.data.status === 'PENDING_PAYMENT' && r.data.canPay === true, `order was ${r.data.status}`);
    expect(r.headers.get('idempotent-replay') === 'false', 'replay header should be false');
    ctx.order = r.data;
    const cart = await call('GET', '/api/cart', { token: ctx.token });
    expect(cart.data.items.length === 0, 'cart should be empty after checkout');
    const p = await call('GET', `/api/products/${ctx.product.id}`);
    expect(p.data.availableQuantity === ctx.startAvailable - 2, `available should drop by 2 (reservation): ${ctx.startAvailable} -> ${p.data.availableQuantity}`);
  });

  await step('retrying checkout with the SAME Idempotency-Key returns the same order and reserves nothing more', async () => {
    const r = await call('POST', '/api/checkout', { token: ctx.token, body: ctx.ship, headers: { 'Idempotency-Key': ctx.key } });
    expectStatus(r, 200, 'idempotent replay');
    expect(r.headers.get('idempotent-replay') === 'true', 'replay header should be true');
    expect(r.data.id === ctx.order.id, 'replay returned a different order');
    const p = await call('GET', `/api/products/${ctx.product.id}`);
    expect(p.data.availableQuantity === ctx.startAvailable - 2, 'replay must not reserve stock again');
    const diff = await call('POST', '/api/checkout', { token: ctx.token, body: { ...ctx.ship, shippingName: 'Someone Else' }, headers: { 'Idempotency-Key': ctx.key } });
    expectStatus(diff, 422, 'same key, different payload');
  });

  await step('simulated payment: DECLINE keeps the reservation, retry with APPROVE marks the order PAID', async () => {
    const d = await call('POST', `/api/orders/${ctx.order.id}/pay`, { token: ctx.token, body: { scenario: 'DECLINE' } });
    expectStatus(d, 200, 'declined payment');
    expect(d.data.status === 'PAYMENT_FAILED' && d.data.payment.status === 'FAILED', 'order should be PAYMENT_FAILED');
    expect(d.data.canPay === true, 'a failed payment must be retryable');
    const ok = await call('POST', `/api/orders/${ctx.order.id}/pay`, { token: ctx.token, body: { scenario: 'APPROVE' } });
    expectStatus(ok, 200, 'approved payment');
    expect(ok.data.status === 'PAID' && ok.data.payment.attempts === 2, `order was ${ok.data.status}, attempts ${ok.data.payment?.attempts}`);
    expectStatus(await call('POST', `/api/orders/${ctx.order.id}/pay`, { token: ctx.token, body: { scenario: 'APPROVE' } }), 409, 'paying a PAID order');
  });

  await step('order history and details show the paid order with its status history', async () => {
    const list = await call('GET', '/api/orders', { token: ctx.token });
    expect(list.data.content.some((o) => o.id === ctx.order.id && o.status === 'PAID'), 'order not in my orders as PAID');
    const detail = await call('GET', `/api/orders/${ctx.order.id}`, { token: ctx.token });
    expect(detail.data.history.length >= 3, 'history should have placed, failed and paid entries');
    expect(detail.data.items[0].productId === ctx.product.id, 'item snapshot missing');
  });

  await step('admin signs in, sees the order, and stock was really deducted', async () => {
    const login = await call('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
    expectStatus(login, 200, 'admin login (set ADMIN_EMAIL / ADMIN_PASSWORD if you changed the seed)');
    expect(login.data.user.role === 'ADMIN', 'seeded user is not ADMIN');
    ctx.admin = login.data.accessToken;
    const orders = await call('GET', `/api/admin/orders?q=${encodeURIComponent(email)}`, { token: ctx.admin });
    expect(orders.data.content.some((o) => o.id === ctx.order.id), 'admin cannot see the customer order');
    const p = await call('GET', `/api/admin/products/${ctx.product.id}`, { token: ctx.admin });
    expect(p.data.reservedQuantity >= 0 && p.data.onHandQuantity === p.data.availableQuantity + p.data.reservedQuantity, 'inconsistent stock numbers');
    const moves = await call('GET', `/api/admin/products/${ctx.product.id}/inventory-movements`, { token: ctx.admin });
    const types = moves.data.content.filter((m) => m.orderId === ctx.order.id).map((m) => m.type);
    expect(types.includes('RESERVED') && types.includes('CONSUMED'), `audit trail should show RESERVED and CONSUMED, got ${types}`);
    const stats = await call('GET', '/api/admin/stats', { token: ctx.admin });
    expectStatus(stats, 200, 'admin stats');
  });

  await step('admin ships the order (with stale-state guard); customer can no longer cancel it', async () => {
    const stale = await call('PATCH', `/api/admin/orders/${ctx.order.id}/status`, { token: ctx.admin, body: { status: 'SHIPPED', expectedCurrentStatus: 'PENDING_PAYMENT' } });
    expectStatus(stale, 409, 'stale expectedCurrentStatus');
    const ship = await call('PATCH', `/api/admin/orders/${ctx.order.id}/status`, { token: ctx.admin, body: { status: 'SHIPPED', expectedCurrentStatus: 'PAID' } });
    expectStatus(ship, 200, 'ship');
    expect(ship.data.status === 'SHIPPED', 'order should be SHIPPED');
    const cancel = await call('POST', `/api/orders/${ctx.order.id}/cancel`, { token: ctx.token });
    expectStatus(cancel, 409, 'cancel after shipping');
    expect(cancel.data.code === 'INVALID_ORDER_STATE', `code was ${cancel.data.code}`);
  });

  await step('a second order can be cancelled and its reservation is released', async () => {
    const before = (await call('GET', `/api/products/${ctx.product.id}`)).data.availableQuantity;
    await call('POST', '/api/cart/items', { token: ctx.token, body: { productId: ctx.product.id, quantity: 1 } });
    const o = await call('POST', '/api/checkout', { token: ctx.token, body: ctx.ship, headers: { 'Idempotency-Key': `e2e-b-${stamp}-${Math.random().toString(36).slice(2, 8)}` } });
    expectStatus(o, 201, 'second checkout');
    expect((await call('GET', `/api/products/${ctx.product.id}`)).data.availableQuantity === before - 1, 'second order should reserve 1');
    const c = await call('POST', `/api/orders/${o.data.id}/cancel`, { token: ctx.token });
    expectStatus(c, 200, 'cancel unpaid order');
    expect(c.data.status === 'CANCELLED', 'order should be CANCELLED');
    expect((await call('GET', `/api/products/${ctx.product.id}`)).data.availableQuantity === before, 'cancel must release the reservation');
  });

  await step('another customer cannot see this customer’s order (404, not 403)', async () => {
    const other = await call('POST', '/api/auth/register', { body: { email: `e2e.other.${stamp}@example.com`, password, fullName: 'Other' } });
    expectStatus(other, 201, 'second customer');
    expectStatus(await call('GET', `/api/orders/${ctx.order.id}`, { token: other.data.accessToken }), 404, 'foreign order');
  });
}

main()
  .catch(() => { /* failure already printed by step() */ })
  .finally(() => {
    console.log(`\n${passed} step(s) passed, ${failures.length} failed.`);
    if (failures.length) { console.log('\nFirst failure:\n  ' + failures[0]); process.exit(1); }
    console.log('All end-to-end checks passed: login -> order placed -> paid -> shipped works against the real backend.');
  });
