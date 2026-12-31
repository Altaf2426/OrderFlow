import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { ordersApi } from '../api/orders';
import { productsApi } from '../api/products';
import { cart, configOverride, customer, order, page, product, summary, testConfig } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/cart');
vi.mock('../api/orders');
vi.mock('../api/products');

beforeEach(() => {
  vi.mocked(productsApi.list).mockResolvedValue(page([product()]));
  vi.mocked(productsApi.categories).mockResolvedValue([]);
  vi.mocked(cartApi.get).mockResolvedValue(cart([]));
  vi.mocked(authApi.me).mockResolvedValue(customer);
});

describe('server-driven configuration (nothing hard-coded in the UI)', () => {
  it('shows a diagnostic screen with the API address and a retry when the backend is unreachable', async () => {
    configOverride.error = new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'We can’t reach the server. Check your connection and try again.' });
    const user = userEvent.setup();
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Can’t reach the OrderFlow server' })).toBeInTheDocument();
    expect(screen.getByText(/localhost:8080/)).toBeInTheDocument();            // VITE_API_BASE_URL default
    expect(screen.getByText(/CORS_ALLOWED_ORIGINS/)).toBeInTheDocument();

    configOverride.error = null;                                                // backend comes up
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Shop' })).toBeInTheDocument();
  });

  it('formats money with the currency and locale chosen by the backend', async () => {
    configOverride.value = { ...testConfig, currency: 'EUR', locale: 'de-DE' };
    renderApp('/');
    expect(await screen.findByText(/42,00\s*€/)).toBeInTheDocument();           // not "$42.00"
  });

  it('builds the sort dropdown and statuses from the backend lists', async () => {
    configOverride.value = { ...testConfig, catalogueSorts: [{ value: 'name_asc', label: 'Alphabetical', description: null }, { value: 'newest', label: 'Fresh arrivals', description: null }] };
    renderApp('/');
    const select = await screen.findByLabelText('Sort by');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Alphabetical', 'Fresh arrivals']);
  });

  it('uses the page size from the backend config when asking for products and orders', async () => {
    configOverride.value = { ...testConfig, defaultPageSize: 7, ordersPageSize: 4 };
    vi.mocked(ordersApi.list).mockResolvedValue(page([summary()], { size: 4 }));
    renderApp('/');
    await screen.findByText('Ceramic Desk Lamp');
    expect(productsApi.list).toHaveBeenCalledWith(expect.objectContaining({ size: 7 }));
  });

  it('renders payment scenarios from the backend and hides the "simulated" labels when the backend says payments are real', async () => {
    configOverride.value = { ...testConfig, paymentSimulated: false, paymentScenarios: [{ value: 'APPROVE', label: 'Always pay', description: 'Custom text from the server.' }] };
    vi.mocked(ordersApi.get).mockResolvedValue(order());
    renderApp('/orders/7/pay', { user: customer });
    expect(await screen.findByRole('radio', { name: /Always pay/ })).toBeInTheDocument();
    expect(screen.getByText('Custom text from the server.')).toBeInTheDocument();
    expect(screen.queryByText(/Simulated payment\./)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pay $84.00' })).toBeInTheDocument();
  });

  it('limits quantity controls by the backend’s maxLineQuantity', async () => {
    configOverride.value = { ...testConfig, maxLineQuantity: 2 };
    vi.mocked(cartApi.get).mockResolvedValue(cart());                           // quantity 2 = the limit
    renderApp('/cart', { user: customer });
    expect(await screen.findByRole('button', { name: 'Increase quantity of Ceramic Desk Lamp' })).toBeDisabled();
  });
});
