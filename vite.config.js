import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import legacy from '@vitejs/plugin-legacy'
import { fileURLToPath } from 'node:url'

// The display is a Raspberry Pi running Chromium 72. Targeting that browser
// directly (instead of a generic ES level) keeps async/await and other syntax
// it supports natively, while lowering what it lacks (e.g. `?.`, `??`).
// cssTarget makes the Lightning CSS minifier avoid emitting properties
// Chromium 72 ignores, such as the `inset` shorthand.
// plugin-legacy's modernPolyfills scans the final bundle and adds core-js
// polyfills for runtime APIs Chromium 72 lacks (e.g. Object.fromEntries,
// which ical.js 2 calls at load time). No separate legacy bundle is built.
const PI_BROWSER = ['chrome72']

export default defineConfig({
  plugins: [
    vue(),
    legacy({
      modernTargets: ['chrome 72'],
      modernPolyfills: true,
      renderLegacyChunks: false
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    open: false,
    fs: {
      // The dev server can serve any file under the project root and listens on
      // every interface, so keep secrets and local data off it. The first six
      // entries are Vite 8's defaults, which this option replaces.
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        'config.json',
        // SQLite network history (absolute, so dependencies' own data/ folders stay servable)
        fileURLToPath(new URL('./data/**', import.meta.url))
      ]
    },
    proxy: {
      // Proxy API requests to backend server
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: PI_BROWSER,
    cssTarget: PI_BROWSER
  }
})
