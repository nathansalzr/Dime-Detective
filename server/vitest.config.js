import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // downloads MongoDB on the first run, once for all files
    globalSetup: './tests/global-setup.js',
    hookTimeout: 120_000,
  },
});
