import { ApiError } from '../api/client.js';

// The server's own message when it refused something, or `fallback` when something broke.
export const errorMessage = (err, fallback) => (err instanceof ApiError && err.status < 500 ? err.message : fallback);
