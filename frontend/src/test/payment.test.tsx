import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { ordersApi } from '../api/orders';
import { cart, customer, failedOrder, order, paidOrder } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/cart');
vi.mock('../api/orders');

beforeEach(() => {
  vi.mocked(authApi.me).mockResolvedValue(customer);
  vi.mocked(cartApi.get).mockResolvedValue(cart([]));
});

describe('simulated payment', () => {
  it('is clearly labelled as simulated and never asks for card details', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    renderApp('/orders/7/pay', { user: customer });
    expect(await screen.findByText(/Simulated payment\./)).toBeInTheDocument();
    expect(screen.getByText(/no card details are collected/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pay $84.00 (simulated)' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/card/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/cvv|cvc|expiry/i)).not.toBeInTheDocument();
  });

  it('shows processing, then the backend’s SUCCESS result on the confirmation page', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    let resolve!: (o: ReturnType<typeof paidOrder>) => void;
    vi.mocked(ordersApi.pay).mockReturnValue(new Promise((r) => { resolve = r; }));
    const user = userEvent.setup();
    renderApp('/orders/7/pay', { user: customer });
    await user.click(await screen.findByRole('button', { name: /Pay \$84.00/ }));

    expect(await screen.findByText('Processing simulated payment…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pay \$84.00/ })).toBeDisabled();
    resolve(paidOrder());

    expect(await screen.findByRole('heading', { name: 'Thank you, your order is confirmed' })).toBeInTheDocument();
    expect(ordersApi.pay).toHaveBeenCalledWith(7, 'APPROVE');
  });

  it('sends the chosen demo scenario to the backend', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    vi.mocked(ordersApi.pay).mockResolvedValue(failedOrder());
    const user = userEvent.setup();
    renderApp('/orders/7/pay', { user: customer });
    await user.click(await screen.findByRole('radio', { name: /Decline/ }));
    await user.click(screen.getByRole('button', { name: /Pay \$84.00/ }));
    await waitFor(() => expect(ordersApi.pay).toHaveBeenCalledWith(7, 'DECLINE'));
  });

  it('renders a backend FAILURE with the reason and offers a retry that is not faked client-side', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    vi.mocked(ordersApi.pay).mockResolvedValueOnce(failedOrder(1)).mockResolvedValueOnce(paidOrder());
    const user = userEvent.setup();
    renderApp('/orders/7/pay', { user: customer });
    await user.click(await screen.findByRole('button', { name: /Pay \$84.00/ }));

    expect(await screen.findByText('Payment was declined')).toBeInTheDocument();
    expect(screen.getByText('Simulated decline: insufficient funds')).toBeInTheDocument();
    expect(screen.getByText(/still reserved/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /confirmed/i })).not.toBeInTheDocument();     // no success without the server saying so

    await user.click(screen.getByRole('button', { name: 'Try payment again' }));
    expect(await screen.findByRole('heading', { name: 'Thank you, your order is confirmed' })).toBeInTheDocument();
    expect(ordersApi.pay).toHaveBeenCalledTimes(2);
  });

  it('prevents repeated clicks from sending duplicate payment requests', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    vi.mocked(ordersApi.pay).mockReturnValue(new Promise(() => { /* stays in flight */ }));
    const user = userEvent.setup();
    renderApp('/orders/7/pay', { user: customer });
    const button = await screen.findByRole('button', { name: /Pay \$84.00/ });
    await user.dblClick(button);
    await user.click(button);
    expect(ordersApi.pay).toHaveBeenCalledTimes(1);
  });

  it('refreshes stale state when the backend says the order can no longer be paid', async () => {
    vi.mocked(ordersApi.get).mockResolvedValueOnce(order()).mockResolvedValue(paidOrder());
    vi.mocked(ordersApi.pay).mockRejectedValue(new ApiError({ status: 409, code: 'INVALID_ORDER_STATE', message: 'This order is PAID and can no longer be paid.' }));
    const user = userEvent.setup();
    renderApp('/orders/7/pay', { user: customer });
    await user.click(await screen.findByRole('button', { name: /Pay \$84.00/ }));
    expect(await screen.findByText(/can no longer be paid/)).toBeInTheDocument();
    // our copy was stale: after the refetch the order is PAID, so we land on the confirmation
    expect(await screen.findByRole('heading', { name: 'Thank you, your order is confirmed' })).toBeInTheDocument();
  });

  it('does not offer payment for an order that is not payable', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order({ status: 'CANCELLED', canPay: false, canCancel: false }));
    renderApp('/orders/7/pay', { user: customer });
    expect(await screen.findByRole('heading', { name: 'This order can’t be paid' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay/ })).not.toBeInTheDocument();
  });

  it('shows a network failure during payment as an error toast without claiming success', async () => {
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    vi.mocked(ordersApi.pay).mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'We can’t reach the server. Check your connection and try again.' }));
    const user = userEvent.setup();
    renderApp('/orders/7/pay', { user: customer });
    await user.click(await screen.findByRole('button', { name: /Pay \$84.00/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/can’t reach the server/i);
    expect(screen.queryByRole('heading', { name: /confirmed/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pay \$84.00/ })).toBeEnabled();                 // can retry
  });
});
