import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/auth';
import { ApiError } from '../api/errors';
import { cartApi } from '../api/cart';
import { productsApi } from '../api/products';
import { tokenStorage } from '../auth/tokenStorage';
import { customer, page } from './fixtures';
import { renderApp } from './utils';

vi.mock('../api/auth');
vi.mock('../api/products');
vi.mock('../api/cart');

beforeEach(() => {
  vi.mocked(productsApi.list).mockResolvedValue(page([]));
  vi.mocked(productsApi.categories).mockResolvedValue([]);
  vi.mocked(cartApi.get).mockResolvedValue({ items: [], totalQuantity: 0, estimatedTotal: 0, hasIssues: false });
});

describe('login', () => {
  it('validates required fields on the client and does not call the API', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it('rejects a malformed email', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'whatever1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it('shows the backend error for wrong credentials and keeps the user on the page', async () => {
    vi.mocked(authApi.login).mockRejectedValue(new ApiError({ status: 401, code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' }));
    const user = userEvent.setup();
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    await user.type(screen.getByLabelText('Email'), 'casey@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-pass1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(tokenStorage.get()).toBeNull();
  });

  it('signs in, stores the token and lands on the shop', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ accessToken: 'jwt-1', tokenType: 'Bearer', expiresInSeconds: 3600, user: customer });
    const user = userEvent.setup();
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    await user.type(screen.getByLabelText('Email'), 'casey@example.com');
    await user.type(screen.getByLabelText('Password'), 'Passw0rd!x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Shop' })).toBeInTheDocument();
    expect(authApi.login).toHaveBeenCalledWith({ email: 'casey@example.com', password: 'Passw0rd!x' });
    expect(tokenStorage.get()).toBe('jwt-1');
  });
});

describe('registration', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, v: { name?: string; email?: string; pw?: string; confirm?: string }) {
    if (v.name) await user.type(screen.getByLabelText('Full name'), v.name);
    if (v.email) await user.type(screen.getByLabelText('Email'), v.email);
    if (v.pw) await user.type(screen.getByLabelText('Password'), v.pw);
    if (v.confirm) await user.type(screen.getByLabelText('Confirm password'), v.confirm);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('enforces the password rules before calling the server', async () => {
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, { name: 'Casey', email: 'casey@example.com', pw: 'short', confirm: 'short' });
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('requires a letter and a digit, and matching confirmation', async () => {
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, { name: 'Casey', email: 'casey@example.com', pw: 'onlyletters', confirm: 'different' });
    expect(await screen.findByText('Include at least one digit')).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('maps an EMAIL_TAKEN conflict onto the email field', async () => {
    vi.mocked(authApi.register).mockRejectedValue(new ApiError({ status: 409, code: 'EMAIL_TAKEN', message: 'An account with this email already exists.' }));
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, { name: 'Casey', email: 'casey@example.com', pw: 'Passw0rd!x', confirm: 'Passw0rd!x' });
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('creates the account without sending the password confirmation', async () => {
    vi.mocked(authApi.register).mockResolvedValue({ accessToken: 'jwt-2', tokenType: 'Bearer', expiresInSeconds: 3600, user: customer });
    const user = userEvent.setup();
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    await fill(user, { name: 'Casey Customer', email: 'casey@example.com', pw: 'Passw0rd!x', confirm: 'Passw0rd!x' });
    await waitFor(() => expect(authApi.register).toHaveBeenCalledWith({ email: 'casey@example.com', password: 'Passw0rd!x', fullName: 'Casey Customer' }));
    expect(await screen.findByRole('heading', { name: 'Shop' })).toBeInTheDocument();
  });
});
