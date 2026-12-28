import { openSync, readSync, closeSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// Read the version off the front of the seed file, so the app knows when to reload it without downloading it.
function seedVersion() {
  const fd = openSync('public/seed_foods.json', 'r')
  const buf = Buffer.alloc(64)
  readSync(fd, buf, 0, 64, 0)
  closeSync(fd)
  return Number(buf.toString().match(/"version":(\d+)/)![1])
}
// GitHub Pages serves from /<repo-name>/. The deploy workflow passes it in as BASE_PATH.
const base = `/${(process.env.BASE_PATH ?? '').replace(/^\/|\/$/g, '')}/`.replace('//', '/')

export default defineConfig({
  base,
  // GitHub numbers every deploy; Settings shows it so two phones can be compared.
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? 'dev'), __SEED_VERSION__: seedVersion() },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}', 'seed_foods.json'],
        globIgnores: ['**/*-ext-*', '**/*vietnamese*'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        ignoreURLParametersMatching: [/^v$/, /^utm_/],
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: 'Tracko',
        short_name: 'Tracko',
        description: 'Type what you ate. Get the macros. Everything stays on your phone.',
        id: base,
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#211a2b',
        theme_color: '#211a2b',
        categories: ['health', 'food'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
})
