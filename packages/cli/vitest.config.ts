import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
    // The first run downloads a mongod binary for mongodb-memory-server.
    hookTimeout: 300_000,
  },
});
