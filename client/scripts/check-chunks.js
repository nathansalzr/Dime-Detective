// Run after `npm run build` (CI does). Checks that visitors only download the 3D library
// when something in 3D is wanted, and that it stays small:
//   - no JavaScript loaded with the page contains three
//   - everything 3D adds on top, the charts and the guide together, is at most 180 kB gzipped
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const MAX_3D_BYTES = 180_000;
// three sets this global, and minifying keeps the name
const THREE_MARKER = '__THREE__';

// The files a chunk always loads with it: import x from "./y.js", but not import("./y.js").
const staticImports = (code) => [...code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g)].map((match) => match[1]);

// Returns { firstLoad, lazy3d, problems }; the sizes are gzipped bytes.
export function checkChunks(dist) {
  const assets = join(dist, 'assets');
  if (!existsSync(join(dist, 'index.html'))) return { problems: [`No build in ${dist}. Run npm run build first.`] };

  const code = new Map(
    readdirSync(assets)
      .filter((file) => file.endsWith('.js'))
      .map((file) => [file, readFileSync(join(assets, file), 'utf8')]),
  );
  const withImports = (files) => {
    const all = new Set(files);
    for (const file of all) for (const next of staticImports(code.get(file))) if (code.has(next)) all.add(next);
    return all;
  };
  const size = (files) => [...files].reduce((total, file) => total + gzipSync(code.get(file)).length, 0);
  const hasThree = (file) => code.get(file).includes(THREE_MARKER);

  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const linked = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((match) => basename(match[1])).filter((file) => code.has(file));
  const first = withImports(linked);
  // with three itself: the charts and the guide, which each come in a file of their own
  const lazy = withImports([...code.keys()].filter((file) => !first.has(file) && [...withImports([file])].some(hasThree)));
  const added = [...lazy].filter((file) => !first.has(file));

  const result = { firstLoad: size(first), lazy3d: size(added), problems: [] };
  if (first.size === 0) result.problems.push('index.html loads no JavaScript, so nothing could be checked.');
  for (const file of first) if (hasThree(file)) result.problems.push(`${file} loads with the page but contains the 3D library.`);
  // Without this, a renamed marker would make both checks pass without looking at anything.
  if (added.length === 0) result.problems.push('No separate 3D chunk was found.');
  if (result.lazy3d > MAX_3D_BYTES) result.problems.push(`The 3D chunk is over ${MAX_3D_BYTES / 1000} kB.`);
  return result;
}

if (import.meta.main) {
  const { firstLoad, lazy3d, problems } = checkChunks(fileURLToPath(new URL('../dist', import.meta.url)));
  const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB gzipped`;
  if (firstLoad !== undefined) {
    console.log(`First-load JavaScript: ${kB(firstLoad)}`);
    console.log(`3D chunk:              ${kB(lazy3d)} (limit ${MAX_3D_BYTES / 1000} kB)`);
  }
  for (const problem of problems) console.error(`FAILED: ${problem}`);
  if (problems.length > 0) process.exitCode = 1;
}
