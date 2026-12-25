import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { appVersion } from './version'

let outDir = 'dist'
const fingerprint = (file: string) =>
  `sha384-${createHash('sha384')
    .update(readFileSync(resolve(outDir, file)))
    .digest('base64')}`

// Expose the app version (from package.json, see version.ts) as __APP_VERSION__
// so it can be stamped into data exports without hand-syncing a second copy.
// https://vite.dev/config/
export default defineConfig({
  // The path the app is served under. GitHub Pages serves it from
  // /my-T-tracker/, and the deploy workflow sets BASE_PATH to say so; left
  // unset, everything (dev, preview, tests) serves from the root as before.
  // scripts/smoke-pages.mjs loads a real build under the Pages path to check it.
  base: process.env.BASE_PATH || '/',
  plugins: [
    react(),
    {
      name: 'find-out-dir',
      configResolved: ({ root, build }) => {
        outDir = resolve(root, build.outDir)
      },
    },
    // Writes dist/sw.js, the service worker: it saves every file of the build
    // on the first visit and serves the app from those after, so it opens
    // offline. It only ever fetches the app's own files from its own address.
    VitePWA({
      // The app registers it itself (src/hooks/useAppUpdates.ts), and the
      // manifests are plain files in public/, one per app icon.
      injectRegister: false,
      manifest: false,
      // 'prompt' means a new version waits until someone presses Update
      // now (src/utils/appUpdate.ts), never taking over by itself.
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg,png,woff2,webmanifest}'],
        // The icons from before icons/2 are only there for pages opened before
        // an update, so there is no need to save them for offline.
        globIgnores: ['icons/*.{png,svg}'],
        cleanupOutdatedCaches: true,
        // Pages can send the new sw.js with the old page for a few minutes
        // after a publish. Saved together they open a blank screen, because
        // the old page asks for scripts the new version no longer has. With a
        // fingerprint, a page that doesn't match is refused and fetched again
        // later.
        manifestTransforms: [
          (entries) => ({
            manifest: entries.map((entry) =>
              entry.url === 'index.html'
                ? { ...entry, integrity: fingerprint('index.html') }
                : entry,
            ),
          }),
        ],
        // Puts the first visit in the service worker's care right away, so
        // the app works offline without having to be opened twice.
        clientsClaim: true,
        inlineWorkboxRuntime: true,
      },
    }),
  ],
  build: {
    // Large enough to keep the cards' pencil edge (src/edges) inside the
    // stylesheet, so a card is never on screen for a moment without it.
    assetsInlineLimit: 6 * 1024,
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
})
