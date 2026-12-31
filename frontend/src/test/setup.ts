import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// /api/config is the network edge like every other service: tests receive the backend's default configuration.
vi.mock('../api/config', async () => {
  const { testConfig, configOverride } = await import('./fixtures');
  return {
    configApi: {
      get: async () => {
        if (configOverride.error) throw configOverride.error;
        return configOverride.value ?? testConfig;
      },
    },
  };
});

afterEach(async () => {
  cleanup();
  window.sessionStorage.clear();
  const { configOverride } = await import('./fixtures');
  configOverride.value = null;
  configOverride.error = null;
});
