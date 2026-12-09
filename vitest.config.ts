import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so tests do not run the PWA plugin.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
