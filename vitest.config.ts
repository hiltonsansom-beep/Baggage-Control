import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so tests do not run the PWA plugin.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Vitest blanks CSS by default. src/theme.test.ts reads the stylesheets as plain text
    // (`?raw`) to check they hold no colours or sizes of their own, so those imports keep their text.
    css: { include: [/\.css\?raw$/] },
  },
});
