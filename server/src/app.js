import express from 'express';
import apiRouter from './routes/index.js';
import { clientRouter } from './routes/client.js';
import { sessionMiddleware } from './config/session.js';
import { notFound, errorHandler } from './middleware/errors.js';
import { noStore, securityHeaders } from './middleware/headers.js';
import { credentialLimit, emailRequestLimit } from './middleware/limits.js';
import { sameOrigin } from './middleware/sameOrigin.js';
import { printEmail } from './services/email.js';

// Builds and returns the Express app. It never connects to the database or
// calls listen(), so tests can import it and send requests with Supertest.
// server.js passes the real session secret and MongoDB session store.
//   production    behind the host's HTTPS proxy: Secure cookies, HTTPS-only header
//   clientOrigin  the site's own address; changes sent from any other are refused
//   limits        slow down repeated passwords; the tests turn this off
//   isLeakedPassword(password)  refuses new passwords from known leaks; off without it,
//                 so the demo and the tests never contact another service
//   sendEmail({ to, subject, text })  without it, emails are printed in the terminal
//   botCheck      { siteKey, verify(token) } from services/botCheck.js, asked before an email
//                 is sent to a typed address; off without it
//   siteUrl       the start of every link in an email
//   clientDir     the built client to serve; without it, only the API answers
export function createApp({
  sessionSecret,
  sessionStore,
  production = false,
  clientOrigin,
  limits = true,
  isLeakedPassword,
  sendEmail,
  botCheck,
  siteUrl = 'http://localhost:5173',
  contactEmail,
  clientDir,
} = {}) {
  // A hosted site must not start without these by accident.
  if (production && !sessionStore?.endAll) throw new Error('In production, sessionStore must come from createSessionStore()');
  for (const [name, value] of Object.entries({ isLeakedPassword, sendEmail, botCheck, contactEmail })) {
    if (production && !value) throw new Error(`In production, ${name} is required`);
  }

  const app = express();
  // read by controllers/auth.js and routes/index.js
  Object.assign(app.locals, { limits, isLeakedPassword, sendEmail: sendEmail ?? printEmail, botCheck, siteUrl, contactEmail });

  // The host ends HTTPS and passes requests on as plain HTTP. This believes its
  // X-Forwarded-Proto, without which the Secure login cookie would never be sent.
  // Don't use req.ip for limits: how many proxies stand in between isn't guaranteed.
  if (production) app.set('trust proxy', 1);

  // Middleware runs top to bottom for every request.
  app.use(securityHeaders({ production, botCheck: Boolean(botCheck) }));
  app.use('/api', noStore);
  if (clientOrigin) app.use('/api', sameOrigin(clientOrigin));
  if (limits) {
    app.use(['/api/auth/login', '/api/auth/signup', '/api/auth/verify', '/api/auth/password'], credentialLimit({ production }));
    app.use(['/api/auth/signup/start', '/api/auth/password/forgot'], emailRequestLimit({ production }));
  }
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
