import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { cartApi } from '../api/cart';
import { ApiError } from '../api/errors';
import { productsApi } from '../api/products';
import { cart, customer, page, product } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/products');
vi.mock('../api/cart');

beforeEach(() => {
  vi.mocked(productsApi.categories).mockResolvedValue(['Books', 'Home']);
  vi.mocked(cartApi.get).mockResolvedValue(cart([]));
  vi.mocked(authApi.me).mockResolvedValue(customer);
});

describe('product catalogue', () => {
  it('shows loading skeletons, then products with price and availability', async () => {
    vi.mocked(productsApi.list).mockResolvedValue(page([
      product(),
      product({ id: 2, name: 'Wool Throw Blanket', price: 74, availableQuantity: 0, availability: 'OUT_OF_STOCK' }),
      product({ id: 3, name: 'Old Mug', price: 12, active: false, availability: 'UNAVAILABLE', availableQuantity: 0 }),
      product({ id: 4, name: 'Webcam', price: 54.9, availableQuantity: 3, availability: 'LOW_STOCK' }),
    ]));
    renderApp('/');
    expect(await screen.findByLabelText('Loading products')).toBeInTheDocument();

    expect(await screen.findByText('Ceramic Desk Lamp')).toBeInTheDocument();
    expect(screen.getByText('$42.00')).toBeInTheDocument();
    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.getByText(/Low stock · 3 left/)).toBeInTheDocument();
    // out-of-stock and inactive products cannot be added
    expect(screen.getByRole('button', { name: 'Add Wool Throw Blanket to cart' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add Old Mug to cart' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add Ceramic Desk Lamp to cart' })).toBeEnabled();
  });

  it('filters by category and sorts, sending the choices to the backend', async () => {
    vi.mocked(productsApi.list).mockResolvedValue(page([product()]));
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByText('Ceramic Desk Lamp');

    await user.selectOptions(screen.getByLabelText('Category'), 'Books');
    await waitFor(() => expect(productsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'Books', page: 0 })));
    await user.selectOptions(screen.getByLabelText('Sort by'), 'price_desc');
    await waitFor(() => expect(productsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'Books', sort: 'price_desc' })));
    await user.click(screen.getByLabelText('In stock only'));
    await waitFor(() => expect(productsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ inStock: true })));
  });

  it('debounces search input into a single backend query', async () => {
    vi.mocked(productsApi.list).mockResolvedValue(page([product()]));
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByText('Ceramic Desk Lamp');
    vi.mocked(productsApi.list).mockClear();
    await user.type(screen.getByLabelText('Search products'), 'lamp');
    await waitFor(() => expect(productsApi.list).toHaveBeenCalledWith(expect.objectContaining({ q: 'lamp' })), { timeout: 3000 });
    expect(vi.mocked(productsApi.list).mock.calls.filter(([p]) => p.q === 'l' || p.q === 'la')).toHaveLength(0);
  });

  it('paginates with Next / Previous', async () => {
    vi.mocked(productsApi.list).mockImplementation(async (p) =>
      page([product({ id: 10 + (p.page ?? 0), name: `Item on page ${(p.page ?? 0) + 1}` })], { page: p.page ?? 0, totalPages: 3, totalElements: 30, first: (p.page ?? 0) === 0, last: (p.page ?? 0) === 2 }));
    const user = userEvent.setup();
    renderApp('/');
    expect(await screen.findByText('Item on page 1')).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Item on page 2')).toBeInTheDocument();
    expect(productsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Item on page 1')).toBeInTheDocument();
  });

  it('shows an empty state with a way to clear the filters', async () => {
    vi.mocked(productsApi.list).mockResolvedValue(page([]));
    renderApp('/?category=Books');
    expect(await screen.findByText('No products match your filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('shows a retryable error when the network is down', async () => {
    vi.mocked(productsApi.list)
      .mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'We can’t reach the server. Check your connection and try again.' }))
      .mockResolvedValue(page([product()]));
    const user = userEvent.setup();
    renderApp('/');
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/can’t reach the server/i)).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ceramic Desk Lamp')).toBeInTheDocument();
  });

  it('sends anonymous visitors to sign in when they try to add to the cart', async () => {
    vi.mocked(productsApi.list).mockResolvedValue(page([product()]));
    const user = userEvent.setup();
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Add Ceramic Desk Lamp to cart' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(cartApi.add).not.toHaveBeenCalled();
  });

  it('adds to the cart for signed-in customers and confirms with a toast', async () => {
    vi.mocked(productsApi.list).mockResolvedValue(page([product()]));
    vi.mocked(cartApi.add).mockResolvedValue(cart());
    const user = userEvent.setup();
    renderApp('/', { user: customer });
    await user.click(await screen.findByRole('button', { name: 'Add Ceramic Desk Lamp to cart' }));
    expect(cartApi.add).toHaveBeenCalledWith(1, 1);
    expect(await screen.findByText('Ceramic Desk Lamp added to your cart')).toBeInTheDocument();
    expect(await screen.findByLabelText('2 items in cart')).toBeInTheDocument();
  });
});
