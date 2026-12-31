import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { cart, cartItem, customer } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/cart');

beforeEach(() => { vi.mocked(authApi.me).mockResolvedValue(customer); });

describe('shopping cart', () => {
  it('shows line totals and an estimated total clearly marked as an estimate', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart([cartItem(), cartItem({ productId: 2, name: 'Mug Set', unitPrice: 28.75, quantity: 1, lineTotal: 28.75 })]));
    renderApp('/cart', { user: customer });
    expect(await screen.findByText('Ceramic Desk Lamp')).toBeInTheDocument();
    expect(screen.getByText('$84.00')).toBeInTheDocument();                         // line total
    expect(screen.getByText('Estimated total')).toBeInTheDocument();
    expect(screen.getByText('$112.75')).toBeInTheDocument();
    expect(screen.getByText(/confirmed by the server/i)).toBeInTheDocument();      // frontend total is not authoritative
  });

  it('changes quantity through the backend and renders the server’s answer', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart());
    vi.mocked(cartApi.setQuantity).mockResolvedValue(cart([cartItem({ quantity: 3, lineTotal: 126 })]));
    const user = userEvent.setup();
    renderApp('/cart', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Increase quantity of Ceramic Desk Lamp' }));
    expect(cartApi.setQuantity).toHaveBeenCalledWith(1, 3);
    expect(await screen.findByText('$126.00', { selector: 'div' })).toBeInTheDocument();
  });

  it('decrease is disabled at quantity 1 (use Remove instead)', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart([cartItem({ quantity: 1, lineTotal: 42 })]));
    renderApp('/cart', { user: customer });
    expect(await screen.findByRole('button', { name: 'Decrease quantity of Ceramic Desk Lamp' })).toBeDisabled();
  });

  it('shows a stock validation error from the backend and keeps the cart unchanged', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart());
    vi.mocked(cartApi.setQuantity).mockRejectedValue(new ApiError({ status: 409, code: 'INSUFFICIENT_STOCK', message: "Only 2 unit(s) of 'Ceramic Desk Lamp' are available." }));
    const user = userEvent.setup();
    renderApp('/cart', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Increase quantity of Ceramic Desk Lamp' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Only 2 unit(s) of 'Ceramic Desk Lamp' are available.");
    await waitFor(() => expect(cartApi.get).toHaveBeenCalledTimes(2));              // re-synced with the server after the conflict
  });

  it('flags lines that became unavailable and blocks checkout', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart([cartItem({ issue: 'INSUFFICIENT_STOCK', availableQuantity: 1 }), cartItem({ productId: 9, name: 'Retired Mug', issue: 'PRODUCT_UNAVAILABLE', active: false, availableQuantity: 0 })]));
    renderApp('/cart', { user: customer });
    expect(await screen.findByText('Not enough stock for this quantity.')).toBeInTheDocument();
    expect(screen.getByText('No longer available. Remove it to continue.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Proceed to checkout' })).toBeDisabled();
  });

  it('removes an item', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart());
    vi.mocked(cartApi.remove).mockResolvedValue(cart([]));
    const user = userEvent.setup();
    renderApp('/cart', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Remove Ceramic Desk Lamp from cart' }));
    expect(cartApi.remove).toHaveBeenCalledWith(1);
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  });

  it('asks for confirmation before clearing the whole cart', async () => {
    vi.mocked(cartApi.get).mockResolvedValue(cart());
    vi.mocked(cartApi.clear).mockResolvedValue(cart([]));
    const user = userEvent.setup();
    renderApp('/cart', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Clear cart' }));
    let dialog = await screen.findByRole('dialog', { name: 'Clear your cart?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep items' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cartApi.clear).not.toHaveBeenCalled();                                   // nothing happens without confirmation

    await user.click(screen.getByRole('button', { name: 'Clear cart' }));
    dialog = await screen.findByRole('dialog', { name: 'Clear your cart?' });
    await user.click(within(dialog).getByRole('button', { name: 'Clear cart' }));
    await waitFor(() => expect(cartApi.clear).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  });
});
