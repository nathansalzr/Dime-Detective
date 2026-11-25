import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.js';

// After this long without an answer, tell the user it's still working (T38).
export const SLOW_MS = 5000;

// A message the user can act on. "Can't reach" covers a request that never got an
// answer (offline: a TypeError from fetch) and a proxy saying the API behind it is down
// (502/503/504: Vite's dev proxy answers 502 when Express is stopped, and hosts do the
// same). Any other 5xx means our server failed; its details are never shown (the API
// hides them too). 401 never gets here: api/client.js sends the user back to login.
const UNREACHABLE = [502, 503, 504];

export function describeError(err) {
  if (!(err instanceof ApiError) || UNREACHABLE.includes(err.status)) {
    return "Can't reach the server. Check your connection (or that the API is running) and try again.";
  }
  if (err.status >= 500) return 'The server had a problem loading this. Try again in a moment.';
  return err.message;
}

// Loads one GET route and tracks its state, so each part of a page can load, fail and
// retry on its own. retry() asks again without reloading the page.
export function useApiData(path) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ data: null, error: '', loading: true, slow: false });

  useEffect(() => {
    let ignore = false; // skip updates if the path changed or the user left the page
    // keep the old error on screen during a retry, so the button stays put (disabled)
    setState((s) => ({ ...s, loading: true, slow: false }));
    const timer = setTimeout(() => {
      if (!ignore) setState((s) => ({ ...s, slow: true }));
    }, SLOW_MS);

    api
      .get(path)
      .then((data) => {
        if (!ignore) setState({ data, error: '', loading: false, slow: false });
      })
      .catch((err) => {
        if (!ignore) setState((s) => ({ ...s, error: describeError(err), loading: false, slow: false }));
      })
      .finally(() => clearTimeout(timer));

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [path, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
