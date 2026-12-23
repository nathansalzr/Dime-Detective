// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { checkChunks } from './check-chunks.js';

let dist;
function build(files) {
  dist = mkdtempSync(join(tmpdir(), 'dime-chunks-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<script type="module" crossorigin src="/assets/index-a.js"></script>');
  for (const [name, code] of Object.entries(files)) writeFileSync(join(dist, 'assets', name), code);
  return checkChunks(dist).problems;
}
afterEach(() => rmSync(dist, { recursive: true, force: true }));

const THREE = 'window.__THREE__="188";';

describe('check-chunks', () => {
  it('passes when three is only in a chunk loaded on demand', () => {
    expect(build({ 'index-a.js': 'import("./Chart3D-b.js")', 'Chart3D-b.js': `import{a}from"./index-a.js";${THREE}` })).toEqual([]);
  });

  it('fails when three is in the main file, or in a file it always imports', () => {
    expect(build({ 'index-a.js': THREE }).join()).toMatch(/index-a\.js loads with the page/);
    rmSync(dist, { recursive: true, force: true });
    expect(build({ 'index-a.js': 'import{a}from"./shared-b.js";', 'shared-b.js': THREE }).join()).toMatch(/shared-b\.js loads with the page/);
  });

  it('fails when the 3D chunk is too big or missing', () => {
    const big = `${THREE}"${randomBytes(200_000).toString('base64')}"`;
    expect(build({ 'index-a.js': 'import("./Chart3D-b.js")', 'Chart3D-b.js': big }).join()).toMatch(/over 180 kB/);
    rmSync(dist, { recursive: true, force: true });
    expect(build({ 'index-a.js': '1' }).join()).toMatch(/No separate 3D chunk/);
  });
});
