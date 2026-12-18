import { defineConfig } from 'vitest/config'

/** Builds the playground and opens it in an installed Chrome, see test/browser. */
export default defineConfig({
  test: {
    include: ['test/browser/**/*.test.ts'],
    testTimeout: 40_000,
    hookTimeout: 300_000,
  },
})
