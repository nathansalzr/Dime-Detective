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

describe('canShow3D', () => {
  it('yes on a capable device, even when the browser has no connection information', () => {
    expect(support.canShow3D()).toBe(true);
  });

  it('yes on 4g without data saver', () => {
    connection({ saveData: false, effectiveType: '4g' });
    expect(support.canShow3D()).toBe(true);
  });

  it('yes with reduced motion: the chart is the same, only without its opening', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(support.canShow3D()).toBe(true);
  });

  it('no with data saver', () => {
    connection({ saveData: true, effectiveType: '4g' });
    expect(support.canShow3D()).toBe(false);
  });

  it.each(['slow-2g', '2g', '3g'])('no on %s', (effectiveType) => {
    connection({ saveData: false, effectiveType });
    expect(support.canShow3D()).toBe(false);
  });

  it('no after it was too slow earlier in this session', () => {
    support.rememberSlow();
    expect(sessionStorage.getItem('dime-detective:3d-slow')).not.toBeNull();
    expect(support.canShow3D()).toBe(false);
  });

  it('no without WebGL2, or when the browser says it would be slow', () => {
    getContext.mockImplementation((type, options) => (options?.failIfMajorPerformanceCaveat ? null : {}));
    expect(support.canShow3D()).toBe(false);
  });

  it('no where WebGL2 does not exist at all, as in these tests', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    expect(support.canShow3D()).toBe(false);
  });

  it('tests WebGL once for both charts, and releases the test context at once', () => {
    support.canShow3D();
    support.canShow3D();

    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getContext).toHaveBeenCalledWith('webgl2', expect.objectContaining({ failIfMajorPerformanceCaveat: true }));
    expect(loseContext).toHaveBeenCalledTimes(1);
  });
});

it('blocked storage breaks nothing', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  expect(() => support.rememberSlow()).not.toThrow();
  expect(support.canShow3D()).toBe(true);
});
