import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/e2e/**/*.test.ts'],
    testTimeout: 15000,
    hookTimeout: 20000,
    pool: 'forks',
    poolOptions: {
      forks: { singleFork: true },
    },
  },
})
