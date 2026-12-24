// Decides, from the settings, how server.js starts the app: createApp's options and the
// address to listen on. Kept apart from server.js so the tests can check that a hosted
// site gets every protection.
export function startOptions({ production, sessionSecret, clientOrigin, inviteCode, contactEmail }, clientDist) {
  return {
    // A host reaches the app from outside, so it listens everywhere there. In development
    // only this computer can connect, not everyone on the same Wi-Fi.
    host: production ? undefined : 'localhost',
    app: {
      sessionSecret,
      production,
      // not checked in development, where the page may be opened as localhost or 127.0.0.1
      clientOrigin: production ? clientOrigin : undefined,
      siteUrl: clientOrigin,
      inviteCode,
      contactEmail,
      // in development Vite serves the pages
      clientDir: production ? clientDist : undefined,
    },
  };
}
