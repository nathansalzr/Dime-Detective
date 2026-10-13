import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // first run downloads a MongoDB binary
    hookTimeout: 120_000,
  },
});
