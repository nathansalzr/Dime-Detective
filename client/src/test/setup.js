import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

// Unmount whatever the previous test rendered so tests don't leak into each other.
afterEach(() => {
  cleanup();
});
