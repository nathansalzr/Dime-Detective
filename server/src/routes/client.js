import { join } from 'node:path';
import express, { Router } from 'express';
import { notFound } from '../middleware/errors.js';

// The browser keeps a copy but asks for a newer one each time, so a release shows up at once.
const neverStale = (res) => res.set('Cache-Control', 'no-cache');

// Serves the built React app (client/dist), so the pages and the API share one address.
export function clientRouter(dir) {
  const router = Router();

  // Vite puts a hash of the content in these names, so a file never changes under its name.
  // A missing one must be a 404: after a new release, an open tab may still ask for an old
  // file, and answering with the page would fail in a confusing way.
  router.use('/assets', express.static(join(dir, 'assets'), { immutable: true, maxAge: '1y', index: false }), notFound);

  // Any other real file, such as an icon. Its name stays the same, so it's checked each time.
  router.use(express.static(dir, { index: false, cacheControl: false, setHeaders: neverStale }));

  // Every other address is a page inside the app (React Router), so it gets index.html.
  router.get('/{*path}', (req, res, next) => {
    neverStale(res);
    res.sendFile('index.html', { root: dir, cacheControl: false }, (err) => {
      // A missing page is a plain 404: the original error names a folder on the server.
      if (err && !res.headersSent) next(err.status === 404 ? undefined : err);
    });
  });

  return router;
}
