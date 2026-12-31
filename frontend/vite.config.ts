import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// `defineConfig` from 'vitest/config' accepts both the Vite options and the `test` block (works on every Vitest version).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    restoreMocks: true,
  },
});
