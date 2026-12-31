import { render } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from '../App';
import { authApi } from '../api/auth';
import type { User } from '../api/types';
import { AuthProvider } from '../auth/AuthContext';
import { tokenStorage } from '../auth/tokenStorage';
import { ConfigProvider } from '../config/ConfigContext';
import { ToastProvider } from '../components/ui/Toast';
import { createQueryClient } from '../queryClient';

/**
 * Renders the REAL app (router, auth provider, guards, forms, query client). Only the network edge (src/api/*) is mocked
 * by the individual test files. When `user` is given, a token is placed in storage and /api/auth/me answers with that user,
 * exactly like a returning visitor whose session is still valid.
 */
export function renderApp(route = '/', opts: { user?: User } = {}) {
  if (opts.user) {
    tokenStorage.set('test-token');
    vi.mocked(authApi.me).mockResolvedValue(opts.user);
  }
  const queryClient = createQueryClient({ retry: false });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <ToastProvider>
          <ConfigProvider>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </ConfigProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
