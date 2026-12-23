// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../lib/themes.js';

// The color tokens: every theme defines all of them, and text and bars stay readable.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokensIn = (block = '') => Object.fromEntries([...block.matchAll(/(--color-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const blockOf = (css, selector) => css.slice(css.indexOf(selector)).match(/\{([^}]*)\}/)?.[1];

const index = read('../index.css');
const themes = read('./themes.css');
const root = tokensIn(blockOf(index, ':root'));
const byTheme = Object.fromEntries(THEMES.map(({ id }) => [id, tokensIn(blockOf(themes, `[data-theme='${id}']`))]));
const sheets = [index, ...readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.css')).map((f) => read(`./${f}`))];

function luminance(hex) {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi).map((pair) => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT = ['text', 'muted', 'link', 'income', 'expense', 'error'];

describe('color tokens', () => {
  it('every token used in a stylesheet exists in :root', () => {
    const used = new Set(sheets.flatMap((css) => [...css.matchAll(/var\((--color-[\w-]+)/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter((name) => !(name in root))).toEqual([]);
  });

  it.each(THEMES.map((t) => t.id))('%s defines every token', (id) => {
    expect(Object.keys(byTheme[id]).sort()).toEqual(Object.keys(root).sort());
  });

  describe.each(THEMES.map((t) => t.id))('%s', (id) => {
    const ratio = (a, b) => contrast(byTheme[id][`--color-${a}`], byTheme[id][`--color-${b}`]);

    it.each(TEXT)('%s text is readable on cards (4.5:1)', (name) => {
      expect(ratio(name, 'surface')).toBeGreaterThanOrEqual(4.5);
    });

    it('text is readable on the page, buttons and the folder (4.5:1)', () => {
      expect(ratio('text', 'bg')).toBeGreaterThanOrEqual(4.5);
      expect(ratio('muted', 'bg')).toBeGreaterThanOrEqual(4.5);
      expect(ratio('on-primary', 'primary')).toBeGreaterThanOrEqual(4.5);
      expect(ratio('on-error', 'error')).toBeGreaterThanOrEqual(4.5);
      expect(ratio('text', 'folder')).toBeGreaterThanOrEqual(4.5);
    });

    it('text beside the page title is readable on the light stripes (4.5:1)', () => {
      const depth = read('./depth.css');
      const usual = depth.match(/opacity: var\(--stripes, ([\d.]+)\)/)[1];
      const strength = Number(blockOf(themes, `[data-theme='${id}']`).match(/--stripes: ([\d.]+)/)?.[1] ?? usual);
      const channels = (name) => byTheme[id][`--color-${name}`].match(/[0-9a-f]{2}/gi).map((pair) => parseInt(pair, 16));
      const [wall, light] = [channels('bg'), channels('primary')];
      const lit = wall.map((c, i) => Math.round(c + (light[i] - c) * strength).toString(16).padStart(2, '0')).join('');
      for (const name of ['text', 'muted']) expect(contrast(byTheme[id][`--color-${name}`], lit)).toBeGreaterThanOrEqual(4.5);
    });

    it('bars, focus outlines and input outlines stand out (3:1)', () => {
      for (const name of ['income', 'expense', 'link', 'field']) expect(ratio(name, 'surface')).toBeGreaterThanOrEqual(3);
      expect(ratio('link', 'bg')).toBeGreaterThanOrEqual(3);
    });
  });
});
