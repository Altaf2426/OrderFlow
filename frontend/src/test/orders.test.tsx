import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { ordersApi } from '../api/orders';
import { cart, customer, failedOrder, order, page, paidOrder, summary } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/cart');
vi.mock('../api/orders');

beforeEach(() => {
  vi.mocked(authApi.me).mockResolvedValue(customer);
  vi.mocked(cartApi.get).mockResolvedValue(cart([]));
});

describe('order history', () => {
  it('lists orders with reference, date, total and status', async () => {
    vi.mocked(ordersApi.list).mockResolvedValue(page([
      summary(), summary({ id: 8, reference: 'OF-20261030-AAAAAA', status: 'DELIVERED', totalAmount: 19.5, canPay: false, canCancel: false }),
    ], { size: 10 }));
    renderApp('/orders', { user: customer });
    expect(await screen.findByRole('link', { name: 'OF-20261031-K7M2QX' })).toHaveAttribute('href', '/orders/7');
    const table = screen.getByRole('table', { name: 'Your orders' });          // scoped: the status filter also lists these labels
    expect(within(table).getByText('Pending payment')).toBeInTheDocument();
    expect(within(table).getByText('Delivered')).toBeInTheDocument();
    expect(within(table).getByText('$19.50')).toBeInTheDocument();
    expect(within(table).getAllByText(/Oct 31, 2026/).length).toBeGreaterThan(0);
  });

  it('filters by status through the backend and shows an empty state', async () => {
    vi.mocked(ordersApi.list).mockImplementation(async (p) => page(p.status ? [] : [summary()], { size: 10 }));
    const user = userEvent.setup();
    renderApp('/orders', { user: customer });
    await screen.findByText('OF-20261031-K7M2QX');
    await user.selectOptions(screen.getByLabelText('Status'), 'CANCELLED');
    expect(await screen.findByText('No orders with this status')).toBeInTheDocument();
    expect(ordersApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'CANCELLED' }));
  });

  it('shows a first-order empty state', async () => {
    vi.mocked(ordersApi.list).mockResolvedValue(page([], { size: 10 }));
    renderApp('/orders', { user: customer });
    expect(await screen.findByText('You haven’t placed any orders yet')).toBeInTheDocument();
  });

  it('shows a retryable error when the list cannot be loaded', async () => {
    vi.mocked(ordersApi.list)
      .mockRejectedValueOnce(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again in a moment.' }))
      .mockResolvedValue(page([summary()], { size: 10 }));
    const user = userEvent.setup();
    renderApp('/orders', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('OF-20261031-K7M2QX')).toBeInTheDocument();
  });
});

describe('order details', () => {
  it('shows item snapshots, totals, simulated payment info, delivery and status history', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order({
      status: 'PAID', canPay: false, payment: { status: 'SUCCEEDED', attempts: 2, failureReason: null, providerReference: 'SIM-AB12CD34', simulated: true },
      history: [
        { fromStatus: null, toStatus: 'PENDING_PAYMENT', actor: 'CUSTOMER', note: 'Order placed; stock reserved', changedAt: '2026-10-31T10:00:00Z' },
        { fromStatus: 'PENDING_PAYMENT', toStatus: 'PAID', actor: 'CUSTOMER', note: 'Simulated payment approved', changedAt: '2026-10-31T10:05:00Z' },
      ],
    }));
    renderApp('/orders/7', { user: customer });
    expect(await screen.findByRole('heading', { name: 'OF-20261031-K7M2QX' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Items in this order' });
    expect(within(table).getByText('Ceramic Desk Lamp')).toBeInTheDocument();
    expect(within(table).getAllByText('$84.00').length).toBeGreaterThan(0);
    expect(screen.getByText(/\(simulated\)/)).toBeInTheDocument();
    expect(screen.getByText('SIM-AB12CD34')).toBeInTheDocument();
    expect(screen.getByText('Simulated payment approved')).toBeInTheDocument();
    expect(screen.getByText('1 Test Street', { exact: false })).toBeInTheDocument();
  });

  it('offers Pay now / Retry payment only when the backend says canPay', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(failedOrder(2));
    renderApp('/orders/7', { user: customer });
    expect(await screen.findByRole('link', { name: 'Retry payment' })).toHaveAttribute('href', '/orders/7/pay');
    expect(screen.getByText('Simulated decline: insufficient funds')).toBeInTheDocument();
  });

  it('hides Cancel when the backend does not allow it', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order({ status: 'SHIPPED', canPay: false, canCancel: false }));
    renderApp('/orders/7', { user: customer });
    await screen.findByRole('heading', { name: 'OF-20261031-K7M2QX' });
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('cancels only after confirmation, then refreshes the UI from the server response', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    vi.mocked(ordersApi.cancel).mockResolvedValue(order({
      status: 'CANCELLED', canPay: false, canCancel: false, reservationExpiresAt: null,
      history: [...order().history, { fromStatus: 'PENDING_PAYMENT', toStatus: 'CANCELLED', actor: 'CUSTOMER', note: 'Cancelled by customer', changedAt: '2026-10-31T10:10:00Z' }],
    }));
    const user = userEvent.setup();
    renderApp('/orders/7', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    const dialog = await screen.findByRole('dialog', { name: /Cancel order OF-20261031-K7M2QX\?/ });
    expect(ordersApi.cancel).not.toHaveBeenCalled();                                   // destructive action needs confirmation

    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(await screen.findByText('Order OF-20261031-K7M2QX cancelled')).toBeInTheDocument();
    expect(ordersApi.cancel).toHaveBeenCalledWith(7);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument());
    expect(screen.getByText('Cancelled by customer')).toBeInTheDocument();
  });

  it('lets the user back out of a cancellation', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    const user = userEvent.setup();
    renderApp('/orders/7', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Keep order' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ordersApi.cancel).not.toHaveBeenCalled();
  });

  it('handles an invalid state transition (stale page) by explaining and re-fetching the real state', async () => {
    vi.mocked(ordersApi.get).mockResolvedValueOnce(paidOrder()).mockResolvedValue(order({ status: 'SHIPPED', canPay: false, canCancel: false, payment: paidOrder().payment }));
    vi.mocked(ordersApi.cancel).mockRejectedValue(new ApiError({ status: 409, code: 'INVALID_ORDER_STATE', message: 'This order is SHIPPED and can no longer be cancelled.' }));
    const user = userEvent.setup();
    renderApp('/orders/7', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel order' }));

    expect(await screen.findByText(/changed in the meantime/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument());
    expect(screen.getByText('Shipped', { selector: 'span' })).toBeInTheDocument();
  });

  it('shows a not-found state for somebody else’s (or a missing) order', async () => {
    vi.mocked(ordersApi.get).mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Order was not found.' }));
    renderApp('/orders/999', { user: customer });
    expect(await screen.findByRole('heading', { name: 'Not found' })).toBeInTheDocument();
    expect(screen.getByText('Order was not found.')).toBeInTheDocument();
  });
});
