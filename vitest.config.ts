import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared') } },
  // jsdom takes several seconds to load on a cold start under parallel workers.
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 20_000 }
})
