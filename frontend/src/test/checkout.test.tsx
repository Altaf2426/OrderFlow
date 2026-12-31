import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { ordersApi } from '../api/orders';
import { cart, cartItem, customer, order } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/cart');
vi.mock('../api/orders');

const networkError = () => new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'We can’t reach the server. Check your connection and try again.' });

beforeEach(() => {
  vi.mocked(authApi.me).mockResolvedValue(customer);
  vi.mocked(cartApi.get).mockResolvedValue(cart());
  vi.mocked(ordersApi.get).mockResolvedValue(order());
});

async function fillAddress(user: ReturnType<typeof userEvent.setup>, address = '1 Test Street, Testville') {
  const box = await screen.findByLabelText('Delivery address');
  await user.clear(box);
  await user.type(box, address);
}

describe('checkout', () => {
  it('reviews the cart and submits once with an Idempotency-Key, then moves on to payment', async () => {
    vi.mocked(ordersApi.checkout).mockResolvedValue({ order: order(), replayed: false });
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    expect(await screen.findByText('2 × Ceramic Desk Lamp')).toBeInTheDocument();
    expect(screen.getByText(/final total is calculated by the server/i)).toBeInTheDocument();

    await fillAddress(user);
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { name: /Pay for order OF-20261031-K7M2QX/ })).toBeInTheDocument();
    expect(ordersApi.checkout).toHaveBeenCalledTimes(1);
    const [body, key] = vi.mocked(ordersApi.checkout).mock.calls[0]!;
    expect(body).toEqual({ shippingName: 'Casey Customer', shippingAddress: '1 Test Street, Testville' });
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  });

  it('validates the delivery address on the client', async () => {
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Place order' }));
    expect(await screen.findByText('Enter the full delivery address')).toBeInTheDocument();
    expect(ordersApi.checkout).not.toHaveBeenCalled();
  });

  it('protects against double clicks: a second click while the first is in flight sends nothing', async () => {
    let resolve!: (v: { order: ReturnType<typeof order>; replayed: boolean }) => void;
    vi.mocked(ordersApi.checkout).mockReturnValue(new Promise((r) => { resolve = r; }));
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await fillAddress(user);
    const button = screen.getByRole('button', { name: 'Place order' });

    await user.dblClick(button);
    await user.click(button);

    await waitFor(() => expect(button).toBeDisabled());
    expect(ordersApi.checkout).toHaveBeenCalledTimes(1);
    resolve({ order: order(), replayed: false });
    expect(await screen.findByRole('heading', { name: /Pay for order/ })).toBeInTheDocument();
    expect(ordersApi.checkout).toHaveBeenCalledTimes(1);
  });

  it('retry after a network failure REUSES the same idempotency key (the first request may have succeeded)', async () => {
    vi.mocked(ordersApi.checkout)
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce({ order: order(), replayed: true });
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await fillAddress(user);
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/won’t be duplicated|will not be duplicated/i);
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByRole('heading', { name: /Pay for order/ })).toBeInTheDocument();

    const keys = vi.mocked(ordersApi.checkout).mock.calls.map((c) => c[1]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('uses a NEW key when the user changes the details after a failed attempt', async () => {
    vi.mocked(ordersApi.checkout).mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ order: order(), replayed: false });
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await fillAddress(user, '1 Test Street, Testville');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');

    await fillAddress(user, '99 Different Road, Elsewhere');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('heading', { name: /Pay for order/ });

    const keys = vi.mocked(ordersApi.checkout).mock.calls.map((c) => c[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('explains insufficient stock per product and links back to the cart', async () => {
    vi.mocked(ordersApi.checkout).mockRejectedValue(new ApiError({
      status: 409, code: 'INSUFFICIENT_STOCK', message: 'Some items are no longer available in the requested quantity.',
      details: { items: [{ productId: 1, name: 'Ceramic Desk Lamp', requested: 2, available: 1, reason: 'INSUFFICIENT_STOCK' }] },
    }));
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await fillAddress(user);
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ceramic Desk Lamp: only 1 available (you asked for 2)');
    expect(screen.getByRole('link', { name: 'Review your cart' })).toHaveAttribute('href', '/cart');
    await waitFor(() => expect(cartApi.get).toHaveBeenCalledTimes(2));                 // cart refreshed so the user sees current stock
  });

  it('tells the user when a product was deactivated meanwhile', async () => {
    vi.mocked(ordersApi.checkout).mockRejectedValue(new ApiError({
      status: 409, code: 'PRODUCT_UNAVAILABLE', message: 'x', details: { items: [{ productId: 1, name: 'Ceramic Desk Lamp', requested: 2, available: 0, reason: 'PRODUCT_UNAVAILABLE' }] },
    }));
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await fillAddress(user);
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByText(/no longer available. Update your cart/i)).toBeInTheDocument();
    expect(screen.getByText(/Ceramic Desk Lamp: unavailable/)).toBeInTheDocument();
  });

  it('maps server validation errors to the fields and never shows internals for 5xx', async () => {
    vi.mocked(ordersApi.checkout)
      .mockRejectedValueOnce(new ApiError({ status: 400, code: 'VALIDATION_FAILED', message: 'invalid', fieldErrors: [{ field: 'shippingAddress', message: 'size must be between 0 and 500' }] }))
      .mockRejectedValueOnce(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again in a moment.' }));
    const user = userEvent.setup();
    renderApp('/checkout', { user: customer });
    await fillAddress(user);
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByText('size must be between 0 and 500')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByText(/Something went wrong on our side/)).toBeInTheDocument();
  });

  it('shows an empty state instead of the form when the cart is empty', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart([]));
    renderApp('/checkout', { user: customer });
    expect(await screen.findByText('Nothing to check out')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Place order' })).not.toBeInTheDocument();
  });

  it('blocks submission while the cart has flagged items', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart([cartItem({ issue: 'OUT_OF_STOCK', availableQuantity: 0 })]));
    renderApp('/checkout', { user: customer });
    expect(await screen.findByRole('button', { name: 'Place order' })).toBeDisabled();
  });
});
