import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The WebGL answer is remembered, so every test loads the module again.
let support;
let getContext;
let loseContext;

beforeEach(async () => {
  vi.resetModules();
  support = await import('./support.js');
  loseContext = vi.fn();
  getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ getExtension: () => ({ loseContext }) }));
  vi.stubGlobal('WebGL2RenderingContext', class {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete navigator.connection;
  localStorage.clear();
  sessionStorage.clear();
});

const connection = (value) => Object.defineProperty(navigator, 'connection', { value, configurable: true });
const reducedMotion = (matches) => vi.stubGlobal('matchMedia', (query) => ({ matches: matches && query === '(prefers-reduced-motion: reduce)' }));

describe('shouldAutoStart', () => {
  it('yes on a capable device, even when the browser has no matchMedia or connection', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(support.shouldAutoStart()).toBe(true);
  });

  it('yes on 4g without data saver', () => {
    connection({ saveData: false, effectiveType: '4g' });
    expect(support.shouldAutoStart()).toBe(true);
  });

  it('no with reduced motion', () => {
    reducedMotion(true);
    expect(support.shouldAutoStart()).toBe(false);
  });

  it('no with data saver', () => {
    connection({ saveData: true, effectiveType: '4g' });
    expect(support.shouldAutoStart()).toBe(false);
  });

  it.each(['slow-2g', '2g', '3g'])('no on %s', (effectiveType) => {
    connection({ saveData: false, effectiveType });
    expect(support.shouldAutoStart()).toBe(false);
  });

  it('no after it was too slow earlier in this session', () => {
    support.rememberSlow();
    expect(sessionStorage.getItem('dime-detective:3d-slow')).not.toBeNull();
    expect(support.shouldAutoStart()).toBe(false);
  });

  it('no without WebGL2, or when the browser says it would be slow', () => {
    getContext.mockImplementation((type, options) => (options?.failIfMajorPerformanceCaveat ? null : {}));
    expect(support.shouldAutoStart()).toBe(false);
    expect(support.hasWebGL2()).toBe(true); // still fine for someone who asks for it
  });

  it('no where WebGL2 does not exist at all, as in these tests', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    expect(support.shouldAutoStart()).toBe(false);
    expect(support.hasWebGL2()).toBe(false);
  });

  it('tests WebGL once for both charts, and releases the test context at once', () => {
    support.shouldAutoStart();
    support.shouldAutoStart();

    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getContext).toHaveBeenCalledWith('webgl2', expect.objectContaining({ failIfMajorPerformanceCaveat: true }));
    expect(loseContext).toHaveBeenCalledTimes(1);
  });
});

describe('the saved choice', () => {
  it('is kept per chart', () => {
    support.saveChoice('category', 'on');
    support.saveChoice('trend', 'off');

    expect(localStorage.getItem('dime-detective:3d:category')).toBe('on');
    expect(support.loadChoice('category')).toBe('on');
    expect(support.loadChoice('trend')).toBe('off');
  });

  it('missing or unknown means no choice', () => {
    expect(support.loadChoice('category')).toBeNull();
    localStorage.setItem('dime-detective:3d:category', 'maybe');
    expect(support.loadChoice('category')).toBeNull();
  });

  it('blocked storage breaks nothing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(support.loadChoice('category')).toBeNull();
    expect(() => support.saveChoice('category', 'on')).not.toThrow();
    expect(() => support.rememberSlow()).not.toThrow();
    expect(support.shouldAutoStart()).toBe(true);
  });
});
