import express from 'express';
import apiRouter from './routes/index.js';
import { clientRouter } from './routes/client.js';
import { sessionMiddleware } from './config/session.js';
import { notFound, errorHandler } from './middleware/errors.js';
import { noStore, securityHeaders } from './middleware/headers.js';
import { sameOrigin } from './middleware/sameOrigin.js';

// Builds and returns the Express app. It never connects to the database or
// calls listen(), so tests can import it and send requests with Supertest.
// server.js passes the real session secret and MongoDB session store.
//   production    behind the host's HTTPS proxy: Secure cookies, HTTPS-only header
//   clientOrigin  the site's own address; changes sent from any other are refused
//   clientDir     the built client to serve; without it, only the API answers
export function createApp({ sessionSecret, sessionStore, production = false, clientOrigin, clientDir } = {}) {
  const app = express();

  // The host ends HTTPS and passes requests on as plain HTTP. This believes its
  // X-Forwarded-Proto, without which the Secure login cookie would never be sent.
  // Don't use req.ip for limits: how many proxies stand in between isn't guaranteed.
  if (production) app.set('trust proxy', 1);

  // Middleware runs top to bottom for every request.
  app.use(securityHeaders({ production }));
  app.use('/api', noStore);
  if (clientOrigin) app.use('/api', sameOrigin(clientOrigin));
  app.use('/api', express.json());
  // Before the routes, so every route can read req.session.
  app.use('/api', sessionMiddleware({ secret: sessionSecret, store: sessionStore, secure: production }));

  // notFound ends /api here, so an unknown API address never gets a page.
  app.use('/api', apiRouter, notFound);
  if (clientDir) app.use(clientRouter(clientDir));

  // These two must stay last: 404 for anything unmatched, then the error handler.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
