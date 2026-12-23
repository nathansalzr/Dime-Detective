import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real charts, ChartFrame and Chart3D, with a pretend 3D scene: jsdom has no WebGL.
const three = vi.hoisted(() => ({ scenes: [], createBarScene: null }));
vi.mock('../charts3d/barScene.js', () => ({ createBarScene: (...args) => three.createBarScene(...args) }));

const categories = [
  { category: 'Rent', expenseCents: 100000 },
  { category: 'Food', expenseCents: 25000 },
];
const months = [
  { month: '2026-10', incomeCents: 300000, expenseCents: 150000 },
  { month: '2026-11', incomeCents: 0, expenseCents: 125000 },
];

let CategoryChart;
let TrendChart;
let frameTime; // what the opening animation "measured", in ms per frame

beforeEach(async () => {
  vi.resetModules(); // the WebGL answer is remembered between charts
  ({ default: CategoryChart } = await import('./CategoryChart.jsx'));
  ({ default: TrendChart } = await import('./TrendChart.jsx'));

  frameTime = Promise.resolve(16);
  three.scenes = [];
  three.createBarScene = vi.fn((host, spec, options) => {
    const scene = { host, spec, options, disposed: 0, flatAtStart: !document.querySelector('.chart-frame--3d') };
    for (const name of ['setLayout', 'setColors', 'show', 'render']) scene[name] = vi.fn();
    scene.animateIn = vi.fn(() => frameTime);
    scene.dispose = vi.fn();
    three.scenes.push(scene);
    return scene;
  });

  // a capable browser, idle at once
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ getExtension: () => null }));
  vi.stubGlobal('requestIdleCallback', (run) => setTimeout(run, 0));
  vi.stubGlobal('cancelIdleCallback', (id) => clearTimeout(id));
});
afterEach(() => {
  cleanup(); // while the pretend browser features are still there
  vi.doUnmock('../charts3d/Chart3D.jsx');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete navigator.connection;
  localStorage.clear();
  sessionStorage.clear();
  delete document.documentElement.dataset.theme;
});

const showCategory = (options) => render(<CategoryChart categories={categories} totalCents={125000} />, options);
const frame = () => document.querySelector('.chart-frame');
const is3D = () => frame().classList.contains('chart-frame--3d');
const until3D = () => waitFor(() => expect(is3D()).toBe(true));
// Long enough for 3D to start if it is going to. React only starts the download when an
// act() ends, and shows the result when the next one does, so one round would look too early.
const settle = async () => {
  for (let round = 0; round < 3; round += 1) await act(() => new Promise((done) => setTimeout(done, 40)));
};
const reducedMotion = () => vi.stubGlobal('matchMedia', () => ({ matches: true }));

describe('starting', () => {
  it('shows the flat chart first, and switches only when the first 3D frame is ready', async () => {
    showCategory();
    expect(screen.getByRole('list', { name: 'Spending by category' })).toBeInTheDocument();
    expect(is3D()).toBe(false);
    expect(three.createBarScene).not.toHaveBeenCalled();

    await until3D();

    const [scene] = three.scenes;
    expect(scene.flatAtStart).toBe(true);
    expect(scene.render).toHaveBeenCalled();
  });

  it('has nothing to press, in 3D or flat, and ignores choices saved by an older version', async () => {
    localStorage.setItem('dime-detective:3d:category', 'off');
    const { unmount } = showCategory();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    await until3D();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    unmount();

    vi.stubGlobal('WebGL2RenderingContext', undefined);
    vi.resetModules();
    ({ default: CategoryChart } = await import('./CategoryChart.jsx'));
    showCategory();
    await settle();
    expect(is3D()).toBe(false);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('waits until the chart is near the screen', async () => {
    let intersect;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback) {
          intersect = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    showCategory();
    await settle();
    act(() => intersect([{ isIntersecting: false }]));
    await settle();
    expect(three.scenes).toHaveLength(0);

    act(() => intersect([{ isIntersecting: true }]));
    await until3D();
  });

  it('works without requestIdleCallback, after a short wait', async () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    const start = performance.now();
    showCategory();
    await until3D();
    expect(performance.now() - start).toBeGreaterThanOrEqual(195); // the plan's 200 ms, less timer rounding
  });

  it('stays flat where the browser has no WebGL2, and never waits for 3D', async () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    showCategory();
    expect(frame()).toHaveClass('chart-frame--flat');
    await settle();

    expect(is3D()).toBe(false);
    expect(three.scenes).toHaveLength(0);
  });
});

it('data saver: stays flat and downloads nothing', async () => {
  const downloaded = vi.fn();
  vi.doMock('../charts3d/Chart3D.jsx', () => {
    downloaded();
    return { default: () => null };
  });
  Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
  showCategory();
  await settle();

  expect(is3D()).toBe(false);
  expect(downloaded).not.toHaveBeenCalled();
});

describe('falling back to the flat chart', () => {
  const isFlat = () => frame().classList.contains('chart-frame--flat');

  it('setup fails: flat, and not tried again', async () => {
    three.createBarScene = vi.fn(() => {
      throw new Error('no context');
    });
    showCategory();
    await settle();
    expect(isFlat()).toBe(true);
    expect(three.createBarScene).toHaveBeenCalledTimes(1);
  });

  it('the download fails: flat', async () => {
    vi.doMock('../charts3d/Chart3D.jsx', () => {
      throw new Error('offline');
    });
    showCategory();
    await settle();
    expect(isFlat()).toBe(true);
    expect(screen.getByRole('list', { name: 'Spending by category' })).toBeInTheDocument();
  });

  it('the graphics context is lost', async () => {
    showCategory();
    await until3D();
    const [scene] = three.scenes;

    act(() => scene.options.onLost());

    expect(isFlat()).toBe(true);
    expect(scene.dispose).toHaveBeenCalled();
  });

  it('too slow: flat now, and it does not start by itself again this session', async () => {
    frameTime = Promise.resolve(51);
    const { unmount } = showCategory();
    await waitFor(() => expect(three.scenes).toHaveLength(1));
    await waitFor(() => expect(is3D()).toBe(false));
    expect(sessionStorage.getItem('dime-detective:3d-slow')).not.toBeNull();
    unmount();

    showCategory();
    await settle();
    expect(three.scenes).toHaveLength(1);
  });

  it.each([50, null])('%s ms a frame is not too slow', async (usual) => {
    frameTime = Promise.resolve(usual);
    showCategory();
    await until3D();
    await settle();
    expect(is3D()).toBe(true);
    expect(sessionStorage.getItem('dime-detective:3d-slow')).toBeNull();
  });
});

describe('while 3D is on', () => {
  it('a new theme gives the bars their new colours', async () => {
    showCategory();
    await until3D();
    const root = document.documentElement;
    for (const name of ['income', 'expense', 'border']) root.style.setProperty(`--color-${name}`, `var-${name}`);

    act(() => {
      root.dataset.theme = 'dracula';
    });

    await waitFor(() => expect(three.scenes[0].setColors).toHaveBeenLastCalledWith({ income: 'var-income', expense: 'var-expense', border: 'var-border' }));
    root.removeAttribute('style');
  });

  it('new data builds a new scene and disposes the old one', async () => {
    const { rerender } = showCategory();
    await until3D();

    rerender(<CategoryChart categories={[{ category: 'Gifts', expenseCents: 5000 }]} totalCents={5000} />);

    expect(three.scenes).toHaveLength(2);
    expect(three.scenes[0].dispose).toHaveBeenCalled();
    expect(three.scenes[1].dispose).not.toHaveBeenCalled();
    expect(three.scenes[1].spec).toEqual({ orientation: 'rows', max: 5000, bars: [{ id: 'Gifts', value: 5000, tone: 'expense' }] });
  });

  it('leaving the page disposes the scene and is not a failure', async () => {
    const { unmount } = showCategory();
    await until3D();
    unmount();
    expect(three.scenes[0].dispose).toHaveBeenCalled();
  });

  it('StrictMode, which runs effects twice, leaves one live scene and no failure', async () => {
    showCategory({ wrapper: StrictMode });
    await until3D();
    await settle();

    expect(three.scenes.length).toBeGreaterThan(1);
    expect(three.scenes.slice(0, -1).every((s) => s.dispose.mock.calls.length > 0)).toBe(true);
    expect(three.scenes.at(-1).dispose).not.toHaveBeenCalled();
    expect(is3D()).toBe(true);
  });
});

describe('with the Motion setting', () => {
  const choose = async (motion) => {
    const { saveMotion } = await import('../lib/motion.js');
    act(() => saveMotion(motion));
  };

  it('on: the bars wait, and grow once enough of the chart can be seen', async () => {
    const watchers = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback, options) {
          watchers.push({ callback, options });
        }
        observe() {}
        disconnect() {}
      },
    );
    showCategory();
    expect(frame()).toHaveClass('chart-frame--waiting');
    act(() => watchers[0].callback([{ isIntersecting: true }])); // near the screen
    await until3D();
    const [scene] = three.scenes;
    expect(scene.options.waiting).toBe(true);
    expect(scene.animateIn).not.toHaveBeenCalled();

    expect(watchers.at(-1).options.threshold).toBeGreaterThan(0.2);
    act(() => watchers.at(-1).callback([{ isIntersecting: true }]));
    expect(scene.animateIn).toHaveBeenCalledTimes(1);

    // switched off while another chart is still waiting out of sight: it just appears
    render(<TrendChart months={months} />);
    act(() => watchers.at(-1).callback([{ isIntersecting: true }]));
    await waitFor(() => expect(three.scenes).toHaveLength(2));
    await choose('off');
    act(() => watchers.at(-1).callback([{ isIntersecting: true }]));
    expect(three.scenes[1].show).toHaveBeenCalled();
    expect(three.scenes[1].animateIn).not.toHaveBeenCalled();
  });

  it('off, by choice or by the device: the same 3D chart, already full', async () => {
    reducedMotion();
    showCategory();
    await until3D();
    expect(three.scenes[0].options.waiting).toBe(false);
    expect(three.scenes[0].animateIn).not.toHaveBeenCalled();
  });

  it('changing it leaves a chart that is showing alone', async () => {
    showCategory();
    await until3D();
    await choose('off');
    await choose('on');
    await settle();
    expect(is3D()).toBe(true);
    expect(three.scenes).toHaveLength(1);
    expect(three.scenes[0].animateIn).toHaveBeenCalledTimes(1);
  });

  it('is not measured while the page is turned, and is when it is flat again', async () => {
    showCategory();
    await until3D();
    const measured = () => three.scenes[0].setLayout.mock.calls.length;
    const page = frame().parentElement;
    const root = document.documentElement;
    const ended = () => page.dispatchEvent(new Event('transitionend', { bubbles: true }));
    const before = measured();

    // the menu opens and the page ends up turned
    page.style.transform = 'rotateY(17deg)';
    root.dataset.menu = 'open';
    ended();
    await settle();
    expect(measured()).toBe(before);

    // motion is switched off in the menu: flat at once, with no transitionend
    page.style.transform = '';
    root.dataset.motion = 'off';
    await waitFor(() => expect(measured()).toBeGreaterThan(before));
    delete root.dataset.menu;
    delete root.dataset.motion;
  });

  it('waits for the card around it to stop moving, and measures again after the page has turned', async () => {
    let arrive;
    const finished = new Promise((resolve) => {
      arrive = resolve;
    });
    const effect = { target: document.body, getComputedTiming: () => ({ endTime: 650 }) };
    document.getAnimations = () => [{ effect, playState: 'running', finished }];
    try {
      showCategory();
      await settle();
      expect(three.scenes).toHaveLength(0);

      arrive();
      await until3D();
      const [scene] = three.scenes;
      const before = scene.setLayout.mock.calls.length;
      frame().parentElement.dispatchEvent(new Event('transitionend', { bubbles: true }));
      expect(scene.setLayout.mock.calls.length).toBe(before + 1);
      // something inside the chart moving changes nothing
      frame().querySelector('.hbar').dispatchEvent(new Event('transitionend', { bubbles: true }));
      expect(scene.setLayout.mock.calls.length).toBe(before + 1);
    } finally {
      delete document.getAnimations;
    }
  });
});

describe('the charts keep their text in both modes', () => {
  it('categories: the same rows, flat and 3D, and bars that match the flat ones', async () => {
    showCategory();
    const text = () => within(screen.getByRole('list', { name: 'Spending by category' })).getAllByRole('listitem').map((row) => row.textContent);
    const flat = text();
    expect(flat).toEqual(['Rent$1,000.00 (80%)', 'Food$250.00 (20%)']);

    await until3D();

    expect(text()).toEqual(flat);
    const { spec, options } = three.scenes[0];
    expect(spec).toEqual({
      orientation: 'rows',
      max: 100000,
      bars: [
        { id: 'Rent', value: 100000, tone: 'expense' },
        { id: 'Food', value: 25000, tone: 'expense' },
      ],
    });
    expect(options.layout.slots.map((slot) => slot.id)).toEqual(['Rent', 'Food']);
  });

  it('months: every amount under its month and in the table, flat and 3D', async () => {
    render(<TrendChart months={months} />);
    const rows = () => within(screen.getByRole('table')).getAllByRole('row').map((row) => [...row.cells].map((cell) => cell.textContent));
    const expected = [
      ['Month', 'Income', 'Spending'],
      ['Oct 2026', '$3,000.00', '$1,500.00'],
      ['Nov 2026', '$0.00', '$1,250.00'],
    ];
    expect(rows()).toEqual(expected);
    const under = () => [...document.querySelectorAll('.vbar-group__amounts')].map((amounts) => [...amounts.children].map((amount) => amount.textContent));
    expect(under()).toEqual(expected.slice(1).map((row) => row.slice(1)));

    await until3D();
    expect(under()).toEqual(expected.slice(1).map((row) => row.slice(1)));

    expect(rows()).toEqual(expected);
    expect(three.scenes[0].spec).toEqual({
      orientation: 'columns',
      max: 300000,
      bars: [
        { id: '2026-10:income', value: 300000, tone: 'income' },
        { id: '2026-10:expense', value: 150000, tone: 'expense' },
        { id: '2026-11:income', value: 0, tone: 'income' },
        { id: '2026-11:expense', value: 125000, tone: 'expense' },
      ],
    });
  });

  it('very large amounts use the table, because they would run into each other', () => {
    const { container } = render(<TrendChart months={[...months, { month: '2026-12', incomeCents: 12345678, expenseCents: 0 }]} />);
    expect(container.querySelector('.trend')).toHaveClass('trend--table');
  });
});
