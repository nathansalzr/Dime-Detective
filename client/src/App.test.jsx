import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App.jsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('shows the API status once /api/health responds', async () => {
    // Fake the network so the test never needs a running server.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'ok' }) }),
    );

    render(<App />);

    expect(await screen.findByText(/API status: ok/)).toBeInTheDocument();
  });
});
