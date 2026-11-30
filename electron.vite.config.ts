import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const sharedAlias = { '@shared': resolve('src/shared') }

// Strict CSP for production builds. The dev server needs inline scripts
// (React Refresh preamble) and a websocket for hot reload, so dev is looser.
const PROD_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  // Sanitized message bodies, each with its own stricter CSP.
  'frame-src hosther-msg:',
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'"
].join('; ')

const DEV_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' ws:",
  'frame-src hosther-msg:',
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'"
].join('; ')

function cspPlugin(): Plugin {
  return {
    name: 'hosther-csp',
    transformIndexHtml(html, ctx) {
      const csp = ctx.server ? DEV_CSP : PROD_CSP
      return html.replace('%HOSTHER_CSP%', csp)
    }
  }
}

export default defineConfig({
  main: {
    resolve: { alias: sharedAlias }
  },
  preload: {
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        // Sandboxed preload scripts must be CommonJS.
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    resolve: { alias: sharedAlias },
    plugins: [react(), cspPlugin()],
    // Never inline assets as data: URLs; the strict CSP (font-src/img-src 'self') would block them.
    build: { assetsInlineLimit: 0 }
  }
})
