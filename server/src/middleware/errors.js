// Runs when no route matched the request.
export function notFound(req, res) {
  res.status(404).json({ error: `Not found: ${req.method} ${req.originalUrl}` });
}

// Express treats any middleware with 4 arguments as an error handler.
// A route that throws (or calls next(err)) ends up here, and every error
// leaves the API in the same shape: { error: "message" }.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err); // too late to answer; Express ends the connection

  const status = err.status ?? err.statusCode ?? 500;

  if (status >= 500) {
    console.error(err);
  }

  if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
  res.status(status).json({
    // Never leak internal details (stack traces, DB errors) on a 500.
    error: status >= 500 ? 'Internal server error' : err.message,
  });
}

export class HttpError extends Error {
  // retryAfter: for a 429, how many seconds to wait
  constructor(status, message, { retryAfter } = {}) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
