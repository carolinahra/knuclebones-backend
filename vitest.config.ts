import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    clearMocks: true,
    exclude: ['src/e2e/**', 'node_modules/**'],
  },
})
