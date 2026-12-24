// Stops in an order that loses nothing: take no new connections, let the running requests
// finish, then close the database. A request still running after `graceMs` is cut off,
// because the host would kill the whole process soon after anyway.
export async function stopServer(server, closeDatabase, graceMs = 8000) {
  // A host's proxy reuses open connections, so each is closed as soon as it has nothing
  // running. Otherwise it could keep sending requests until they are cut off at the end.
  server.prependListener('request', (req, res) => res.setHeader('Connection', 'close'));
  const sweep = setInterval(() => server.closeIdleConnections(), 100);
  const limit = setTimeout(() => server.closeAllConnections(), graceMs);
  await new Promise((resolve) => {
    server.close(resolve);
  });
  clearInterval(sweep);
  clearTimeout(limit);
  await closeDatabase();
}
