import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { theme } from './src/theme.ts';

// The site is served from https://hiltonsansom-beep.github.io/Baggage-Control/
// The capital letters matter: GitHub Pages paths are case sensitive.
const BASE = '/Baggage-Control/';

// Fills %THEME_COLOR% in index.html from the theme file.
const themeColorPlugin = (): Plugin => ({
  name: 'theme-color-meta',
  transformIndexHtml: (html) => html.replaceAll('%THEME_COLOR%', theme.color.background),
});

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    themeColorPlugin(),
    VitePWA({
      // 'prompt' never swaps in a new version by itself. The update banner
      // that asks the user to reload is built in phase 7.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: BASE,
        name: 'Baggage Control',
        short_name: 'Baggage Control',
        description: 'Personal holiday packing app that works offline.',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: theme.color.background,
        theme_color: theme.color.background,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Cache every built file so the whole app works offline after the first visit.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
