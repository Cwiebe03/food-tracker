import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Must match the GitHub Pages address: https://<user>.github.io/food-tracker/
  base: '/food-tracker/',
  define: { __BUILT__: JSON.stringify(new Date().toISOString()) }, // shown in Settings as the version
  plugins: [
    react(),
    VitePWA({
      // "prompt": a new version waits for a tap, so it never reloads mid-entry.
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        id: '/food-tracker/',
        name: 'Food Tracker',
        short_name: 'Food',
        description: 'A personal food diary that stays on your phone.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f6f7f4',
        theme_color: '#f6f7f4',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,json,wasm}'],
        // The label reader is 7 MB, so it's saved the first time it's used instead of with every install.
        globIgnores: ['reader/**'],
        runtimeCaching: [
          {
            urlPattern: /\/food-tracker\/reader\//,
            handler: 'CacheFirst',
            options: { cacheName: 'label-reader-7.0.0' },
          },
        ],
      },
    }),
  ],
})
