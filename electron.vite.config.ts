import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Inline styles are allowed because xterm.js adds style elements. Scripts are not.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'"

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [
      react(),
      {
        // Build only: the dev server needs inline scripts for live reload.
        name: 'content-security-policy',
        apply: 'build',
        transformIndexHtml: () => [
          { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }
        ]
      }
    ]
  }
})
