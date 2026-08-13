// Separate build config for the GitHub Pages demo deploy. Kept apart from
// vite.config.js (which local dev / Docker / a real production deploy still
// use unmodified) because this build needs a non-root `base` path and a
// different HTML entry point (index.gh-pages.html -> src/demo/main.jsx,
// which installs an in-browser fake API before the app renders -- see
// src/demo/adapter.js).
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, renameSync } from 'node:fs'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

// Must match the GitHub repo this is published from: https://<owner>.github.io/<repo>/
const REPO_NAME = 'Generate67-capstone-team-6'
const OUT_DIR = 'dist-gh-pages'

// Rollup emits the built HTML under the same name as its source entry file
// (index.gh-pages.html), but GitHub Pages only serves a file literally
// named index.html at a directory's root -- so rename it after the build
// instead of touching the real frontend/index.html used by every other
// build target.
function renameEntryHtmlPlugin() {
  return {
    name: 'rename-gh-pages-entry-html',
    closeBundle() {
      const from = resolve(__dirname, OUT_DIR, 'index.gh-pages.html')
      const to = resolve(__dirname, OUT_DIR, 'index.html')
      if (existsSync(from)) renameSync(from, to)
    },
  }
}

export default defineConfig({
  plugins: [react(), renameEntryHtmlPlugin()],
  base: `/${REPO_NAME}/`,
  build: {
    outDir: OUT_DIR,
    rollupOptions: {
      input: resolve(__dirname, 'index.gh-pages.html'),
    },
  },
})
