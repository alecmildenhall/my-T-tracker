import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { appVersion } from './version'

// Expose the app version (from package.json, see version.ts) as __APP_VERSION__
// so it can be stamped into data exports without hand-syncing a second copy.
// https://vite.dev/config/
export default defineConfig({
  // The path the app is served under. GitHub Pages serves it from
  // /my-T-tracker/, and the deploy workflow sets BASE_PATH to say so; left
  // unset, everything (dev, preview, tests) serves from the root as before.
  // scripts/smoke-pages.mjs loads a real build under the Pages path to check it.
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
})
