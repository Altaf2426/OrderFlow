import { QueryClient } from '@tanstack/react-query';
import { ApiError, normalizeError } from './api/errors';

/** Retries only transient failures (network / 5xx) once. Never retries 4xx and never retries mutations. */
export function createQueryClient(options: { retry?: boolean } = {}): QueryClient {
  const retry = options.retry ?? true;
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) => {
          if (!retry || count >= 1) return false;
          const e: ApiError = normalizeError(error);
          return e.isNetwork || e.isServer;
        },
        staleTime: 15_000,
      },
      mutations: { retry: false },
    },
  });
}
