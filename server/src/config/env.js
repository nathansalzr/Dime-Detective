// The only file that reads process.env. Everything else imports the config
// object this returns, so a missing variable fails at startup, not mid-request.

const REQUIRED = ['MONGODB_URI', 'SESSION_SECRET', 'FIELD_KEY', 'LOOKUP_KEY'];
const NODE_ENVS = ['development', 'test', 'production'];
const PRODUCTION_ONLY = ['RESEND_API_KEY', 'EMAIL_FROM', 'CONTACT_EMAIL', 'TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'];
// Cloudflare's published test keys, which work anywhere and let everyone through.
const TURNSTILE_TEST_KEY = /^[123]x0{10}/;
const MIN_SECRET_LENGTH = 32;

// The site's address as browsers send it in Origin: https, the host, and nothing after it.
function publicOrigin(value) {
  const url = URL.canParse(value ?? '') ? new URL(value) : null;
  if (url?.protocol !== 'https:' || url.href !== `${url.origin}/`) {
    throw new Error('In production, CLIENT_ORIGIN must be the full address of the site, like https://example.com');
  }
  return url.origin;
}

function cleanPort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a whole number from 1 to 65535');
  return port;
}

function key(source, name) {
  if (!/^[0-9a-f]{64}$/i.test(source[name])) throw new Error(`${name} must be 64 characters, 0-9 and a-f (see server/.env.example)`);
  return Buffer.from(source[name], 'hex');
}

export function loadEnv(source = process.env) {
  const missing = REQUIRED.filter((name) => !source[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Create server/.env (see server/.env.example).',
    );
  }

  // A typo here would quietly turn every production protection off, so it stops the start.
  const nodeEnv = source.NODE_ENV || 'development';
  if (!NODE_ENVS.includes(nodeEnv)) throw new Error(`NODE_ENV must be one of: ${NODE_ENVS.join(', ')}`);
  const production = nodeEnv === 'production';
  if (production && source.SESSION_SECRET.length < MIN_SECRET_LENGTH) {
    throw new Error(`In production, SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }

  const trimmed = (name) => source[name]?.trim() || undefined;
  const missingOnline = PRODUCTION_ONLY.filter((name) => !trimmed(name));
  if (production && missingOnline.length > 0) throw new Error(`Missing in production: ${missingOnline.join(', ')}`);
  const resendApiKey = trimmed('RESEND_API_KEY');
  if (/\s/.test(resendApiKey ?? '')) throw new Error('RESEND_API_KEY must not contain spaces or line breaks');
  if (resendApiKey && !trimmed('EMAIL_FROM')?.includes('@')) throw new Error('EMAIL_FROM must be the address emails come from');

  const turnstile = { siteKey: trimmed('TURNSTILE_SITE_KEY'), secretKey: trimmed('TURNSTILE_SECRET_KEY') };
  if (Boolean(turnstile.siteKey) !== Boolean(turnstile.secretKey)) {
    throw new Error(`The bot check also needs ${turnstile.siteKey ? 'TURNSTILE_SECRET_KEY' : 'TURNSTILE_SITE_KEY'}`);
  }
  for (const [name, value] of [['TURNSTILE_SITE_KEY', turnstile.siteKey], ['TURNSTILE_SECRET_KEY', turnstile.secretKey]]) {
    if (production && TURNSTILE_TEST_KEY.test(value)) throw new Error(`In production, ${name} can't be one of Cloudflare's test keys`);
  }

  const contactEmail = trimmed('CONTACT_EMAIL');
  if (contactEmail && !/^[^\s@<>]+@[^\s@<>]+$/.test(contactEmail)) throw new Error('CONTACT_EMAIL must be only an email address');

  const fieldKey = key(source, 'FIELD_KEY');
  const lookupKey = key(source, 'LOOKUP_KEY');
  if (fieldKey.equals(lookupKey)) throw new Error('FIELD_KEY and LOOKUP_KEY must be different');

  return Object.freeze({
    nodeEnv,
    production,
    port: cleanPort(source.PORT || 5000),
    mongodbUri: source.MONGODB_URI,
    sessionSecret: source.SESSION_SECRET,
    fieldKey,
    lookupKey,
    resendApiKey,
    emailFrom: trimmed('EMAIL_FROM'),
    turnstile: turnstile.siteKey ? turnstile : undefined, // without it there is no bot check
    contactEmail,
    clientOrigin: production ? publicOrigin(source.CLIENT_ORIGIN) : (trimmed('CLIENT_ORIGIN') ?? 'http://localhost:5173').replace(/\/$/, ''),
  });
}
