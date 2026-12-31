import { apiClient } from './client';
import type { AppConfig } from './types';

export const configApi = {
  /** Public endpoint: currency, locale, statuses, sort options, payment scenarios and limits all come from the backend. */
  get: () => apiClient.get<AppConfig>('/api/config').then((r) => r.data),
};
