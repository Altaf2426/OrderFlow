import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminApi } from '../api/admin';
import { apiClient } from '../api/client';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { productsApi } from '../api/products';
import { tokenStorage } from '../auth/tokenStorage';
import type { AdminStats } from '../api/types';
import { admin, adminProduct, cart, customer, order, page, paidOrder, summary } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/cart');
vi.mock('../api/products');
vi.mock('../api/admin');

const stats: AdminStats = {
  totalOrders: 12, revenue: 1234.5, activeProducts: 14, lowStockProducts: 3, lowStockThreshold: 5,
  ordersByStatus: { PENDING_PAYMENT: 2, PAYMENT_FAILED: 1, PAID: 4, SHIPPED: 2, DELIVERED: 2, CANCELLED: 1 },
};

beforeEach(() => {
  vi.mocked(cartApi.get).mockResolvedValue(cart([]));
  vi.mocked(productsApi.list).mockResolvedValue(page([]));
  vi.mocked(productsApi.categories).mockResolvedValue([]);
});

describe('route protection', () => {
  it('redirects anonymous visitors from protected pages to sign in', async () => {
    renderApp('/orders');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('redirects anonymous visitors away from the admin area', async () => {
    renderApp('/admin');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(adminApi.stats).not.toHaveBeenCalled();
  });

  it('shows a forbidden page (and makes no admin API call) for a customer who opens /admin', async () => {
    renderApp('/admin', { user: customer });
    expect(await screen.findByRole('heading', { name: 'You don’t have access to this page' })).toBeInTheDocument();
    expect(adminApi.stats).not.toHaveBeenCalled();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('hides the Admin link from customers and shows it to admins', async () => {
    const { unmount } = renderApp('/', { user: customer });
    await screen.findByRole('heading', { name: 'Shop' });
    await screen.findByRole('link', { name: /Casey/ });
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    unmount();
    tokenStorage.clear();

    renderApp('/', { user: admin });
    expect(await screen.findByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });

  it('a 403 from the API (role changed server-side) is shown as "Not allowed", not as a crash', async () => {
    vi.mocked(adminApi.stats).mockRejectedValue(new ApiError({ status: 403, code: 'FORBIDDEN', message: 'You do not have permission to perform this action.' }));
    renderApp('/admin', { user: admin });
    expect(await screen.findByRole('heading', { name: 'Not allowed' })).toBeInTheDocument();
    expect(screen.getByText(/do not have permission/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  describe('expired session (401 from the real Axios client)', () => {
    const original = apiClient.defaults.adapter;
    afterEach(() => { apiClient.defaults.adapter = original; });

    it('signs the user out once and returns them to the sign-in page with an explanation', async () => {
      vi.mocked(authApi.me).mockResolvedValue(customer);
      renderApp('/account', { user: customer });
      expect(await screen.findByRole('heading', { name: 'Your account' })).toBeInTheDocument();

      let calls = 0;
      apiClient.defaults.adapter = (async (config: never) => {
        calls += 1;
        const { AxiosError } = await import('axios');
        throw new AxiosError('401', 'ERR_BAD_REQUEST', config, null, { status: 401, statusText: '', headers: {}, config,
          data: { timestamp: 'x', status: 401, code: 'UNAUTHORIZED', message: 'expired', path: '/api/orders' } });
      }) as never;
      await act(async () => { await apiClient.get('/api/orders').catch(() => undefined); });

      expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
      expect(screen.getByText('Your session has ended. Please sign in again.')).toBeInTheDocument();
      expect(tokenStorage.get()).toBeNull();
      expect(calls).toBe(1);
    });
  });
});

describe('admin area', () => {
  it('shows summary metrics from the stats endpoint with links to the filtered lists', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.stats).mockResolvedValue(stats);
    renderApp('/admin', { user: admin });
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByText('$1,234.50')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Low stock/ })).toHaveAttribute('href', '/admin/products?lowStock=true');
    expect(screen.getByRole('link', { name: /Awaiting payment/ })).toHaveTextContent('3');
  });

  it('lists products with stock columns and filters low stock through the backend', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.products).mockResolvedValue(page([adminProduct(), adminProduct({ id: 2, name: 'Retired Mug', sku: 'OLD-1', active: false, availability: 'UNAVAILABLE' })]));
    const user = userEvent.setup();
    renderApp('/admin/products', { user: admin });
    const table = await screen.findByRole('table', { name: 'Products and stock levels' });
    expect(within(table).getByText('Ceramic Desk Lamp')).toBeInTheDocument();
    expect(within(table).getByText('Inactive')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Low stock only'));
    await waitFor(() => expect(adminApi.products).toHaveBeenLastCalledWith(expect.objectContaining({ lowStock: true })));
  });

  it('adjusts stock with a reason and surfaces the “below reserved” rule from the backend', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.products).mockResolvedValue(page([adminProduct()]));
    vi.mocked(adminApi.adjustStock)
      .mockRejectedValueOnce(new ApiError({ status: 409, code: 'STOCK_BELOW_RESERVED', message: 'On-hand stock cannot drop below the quantity already reserved by open orders.' }))
      .mockResolvedValueOnce(adminProduct({ onHandQuantity: 15 }));
    const user = userEvent.setup();
    renderApp('/admin/products', { user: admin });
    await user.click(await screen.findByRole('button', { name: 'Adjust stock for Ceramic Desk Lamp' }));
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));          // empty form: client validation
    expect(await within(dialog).findByText('Enter a change other than 0')).toBeInTheDocument();
    expect(adminApi.adjustStock).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/Change/), '-50');
    await user.type(within(dialog).getByLabelText('Reason'), 'Audit');
    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));
    expect(await within(dialog).findByText(/Can’t go below the 2 unit\(s\) reserved/)).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText(/Change/));
    await user.type(within(dialog).getByLabelText(/Change/), '-5');
    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));
    expect(await screen.findByText('Ceramic Desk Lamp: on hand is now 15')).toBeInTheDocument();
    expect(adminApi.adjustStock).toHaveBeenLastCalledWith(1, -5, 'Audit');
  });

  it('asks for confirmation before deactivating a product', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.products).mockResolvedValue(page([adminProduct()]));
    vi.mocked(adminApi.setProductActive).mockResolvedValue(adminProduct({ active: false }));
    const user = userEvent.setup();
    renderApp('/admin/products', { user: admin });
    await user.click(await screen.findByRole('button', { name: 'Deactivate Ceramic Desk Lamp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Deactivate Ceramic Desk Lamp?' });
    expect(adminApi.setProductActive).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(adminApi.setProductActive).toHaveBeenCalledWith(1, false));
  });

  it('validates the product form and reports a duplicate SKU on the SKU field', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.createProduct).mockRejectedValue(new ApiError({ status: 409, code: 'DUPLICATE_SKU', message: 'dup' }));
    const user = userEvent.setup();
    renderApp('/admin/products/new', { user: admin });
    await user.click(await screen.findByRole('button', { name: 'Create product' }));
    expect(await screen.findByText('Enter a SKU')).toBeInTheDocument();
    expect(screen.getByText('Enter a name')).toBeInTheDocument();
    expect(adminApi.createProduct).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('SKU'), 'HM-LP-010');
    await user.type(screen.getByLabelText('Name'), 'Lamp');
    await user.type(screen.getByLabelText('Category'), 'Home');
    await user.type(screen.getByLabelText('Price (USD)'), '19.99');
    await user.click(screen.getByRole('button', { name: 'Create product' }));
    expect(await screen.findByText('Another product already uses this SKU.')).toBeInTheDocument();
    expect(adminApi.createProduct).toHaveBeenCalledWith(expect.objectContaining({ sku: 'HM-LP-010', price: 19.99, initialStock: 0 }));
  });

  it('moves a paid order to shipped, sending the status the admin was looking at (stale-state guard)', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.order).mockResolvedValue(paidOrder());
    vi.mocked(adminApi.changeOrderStatus).mockResolvedValue(order({ status: 'SHIPPED', canPay: false, canCancel: false, payment: paidOrder().payment }));
    const user = userEvent.setup();
    renderApp('/admin/orders/7', { user: admin });
    await user.click(await screen.findByRole('button', { name: 'Mark as shipped' }));
    expect(adminApi.changeOrderStatus).toHaveBeenCalledWith(7, 'SHIPPED', 'PAID', undefined);
    expect(await screen.findByRole('button', { name: 'Mark as delivered' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('handles a stale admin action by explaining and reloading the order', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.order).mockResolvedValueOnce(paidOrder()).mockResolvedValue(order({ status: 'SHIPPED', canPay: false, canCancel: false }));
    vi.mocked(adminApi.changeOrderStatus).mockRejectedValue(new ApiError({ status: 409, code: 'STALE_ORDER_STATE', message: 'This order is now SHIPPED.' }));
    const user = userEvent.setup();
    renderApp('/admin/orders/7', { user: admin });
    await user.click(await screen.findByRole('button', { name: 'Mark as shipped' }));
    expect(await screen.findByText(/changed by someone else/i)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Mark as delivered' })).toBeInTheDocument();
  });

  it('filters the order list by status and search text', async () => {
    vi.mocked(authApi.me).mockResolvedValue(admin);
    vi.mocked(adminApi.orders).mockResolvedValue(page([summary()]));
    const user = userEvent.setup();
    renderApp('/admin/orders', { user: admin });
    expect(await screen.findByRole('link', { name: 'OF-20261031-K7M2QX' })).toHaveAttribute('href', '/admin/orders/7');
    await user.selectOptions(screen.getByLabelText('Status'), 'PAID');
    await waitFor(() => expect(adminApi.orders).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'PAID' })));
    await user.type(screen.getByLabelText('Search'), 'casey');
    await waitFor(() => expect(adminApi.orders).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'casey', status: 'PAID' })), { timeout: 3000 });
  });
});
