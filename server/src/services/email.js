const RESEND = 'https://api.resend.com/emails';

// Returns a function that sends one email through Resend.
export function createMailer({ apiKey, from, fetch = globalThis.fetch, timeoutMs = 10_000 }) {
  return async function sendEmail({ to, subject, text }) {
    const res = await fetch(RESEND, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // only the number: the answer can repeat the address, and this ends up in the logs
    if (!res.ok) throw new Error(`The email service answered ${res.status}`);
  };
}

// For development without an email service: the link appears in the terminal instead.
export async function printEmail({ to, subject, text }) {
  console.log(`\n--- Email to ${to} (not sent) ---\n${subject}\n\n${text}\n---\n`);
}

// The secret part of a link comes after a #, which browsers never send to a server, so it
// doesn't end up in anyone's logs.
export const signupEmail = (siteUrl, token) => ({
  subject: 'Finish setting up Dime Detective',
  text: `Open this link to choose your name and password:

${siteUrl}/finish-signup#${token}

It works once, for 24 hours. If you didn't ask for it, ignore this email. No account was made.`,
});

export const alreadyRegisteredEmail = (siteUrl) => ({
  subject: 'You already have a Dime Detective account',
  text: `Someone, probably you, asked to sign up with this address. You already have an account, so just log in:

${siteUrl}/login

If it wasn't you, ignore this email. Nothing has changed.`,
});

export const resetEmail = (siteUrl, token) => ({
  subject: 'Choose a new Dime Detective password',
  text: `Open this link to choose a new password:

${siteUrl}/reset-password#${token}

It works once, for 30 minutes. If you didn't ask for it, ignore this email. Your password stays the same.`,
});

export const passwordChangedEmail = (siteUrl) => ({
  subject: 'Your Dime Detective password was changed',
  text: `Your password was changed with a link sent to this address, and every browser was logged out.

If it wasn't you, someone can read your email. Secure your email account first, then choose a new password here:

${siteUrl}/forgot-password`,
});

export const accountDeletedEmail = (contactEmail) => ({
  subject: 'Your Dime Detective account was deleted',
  text: `Your account and everything in it were deleted, using your password. There is nothing left to do.

If it wasn't you, someone knows your password. Change it anywhere else you use it${contactEmail ? `, and write to ${contactEmail}` : ''}.`,
});

export const verifyEmail = (siteUrl, token) => ({
  subject: 'Verify your email for Dime Detective',
  text: `Open this link to verify your email. Then log in as usual:

${siteUrl}/verify-email#${token}

It works once, for 24 hours. If you didn't just try to log in, someone else knows your password. Don't open the link.`,
});
