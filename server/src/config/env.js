// The only file that reads process.env. Everything else imports the config
// object this returns, so a missing variable fails at startup, not mid-request.

const REQUIRED = ['MONGODB_URI', 'SESSION_SECRET'];

export function loadEnv(source = process.env) {
  const missing = REQUIRED.filter((name) => !source[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Create server/.env (see server/.env.example).',
    );
  }

  return Object.freeze({
    nodeEnv: source.NODE_ENV ?? 'development',
    port: Number(source.PORT ?? 5000),
    mongodbUri: source.MONGODB_URI,
    sessionSecret: source.SESSION_SECRET,
    clientOrigin: source.CLIENT_ORIGIN ?? 'http://localhost:5173',
  });
}
