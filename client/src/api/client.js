// Every request to the API goes through here, so headers, error handling,
// and the session cookie (credentials: 'include') are handled in one place.

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// AuthContext registers a function here. Any 401 from a protected route means the
// session ended (expired or logged out in another tab), so the app returns to login.
// That includes the Settings routes (/auth/me, /auth/me/password). Only the two
// credential checks are skipped: a 401 from login just means a wrong password.
const CREDENTIAL_CHECKS = ['/auth/login', '/auth/signup'];
let onUnauthorized = () => {};
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

async function request(method, path, body) {
  const options = { method, credentials: 'include' };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`/api${path}`, options);

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 && !CREDENTIAL_CHECKS.includes(path)) onUnauthorized();
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
};
