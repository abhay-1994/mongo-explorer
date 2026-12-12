import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs, so one build works below whatever path a server mounts it on.
  base: './',
  plugins: [react()],
  server: {
    // `npm run dev` talks to the API of the example application.
    proxy: {
      '/api': 'http://localhost:3000/mongo-explorer',
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
