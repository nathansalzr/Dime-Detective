import express from 'express';
import apiRouter from './routes/index.js';
import { sessionMiddleware } from './config/session.js';
import { notFound, errorHandler } from './middleware/errors.js';

// Builds and returns the Express app. It never connects to the database or
// calls listen(), so tests can import it and send requests with Supertest.
// server.js passes the real session secret and MongoDB session store.
export function createApp({ sessionSecret, sessionStore, secureCookies = false } = {}) {
  const app = express();

  // Middleware runs top to bottom for every request.
  app.use(express.json());
  // Before the routes, so every route can read req.session.
  app.use(sessionMiddleware({ secret: sessionSecret, store: sessionStore, secure: secureCookies }));

  app.use('/api', apiRouter);

  // These two must stay last: 404 for anything unmatched, then the error handler.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
