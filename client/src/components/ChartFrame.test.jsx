import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real charts, ChartFrame and Chart3D, with a pretend 3D scene: jsdom has no WebGL.
const three = vi.hoisted(() => ({ scenes: [], createBarScene: null }));
vi.mock('../charts3d/barScene.js', () => ({ createBarScene: (...args) => three.createBarScene(...args) }));

const NOTE = "3D view isn't available here, so this chart stays flat.";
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
    for (const name of ['setLayout', 'setColors', 'setView', 'render']) scene[name] = vi.fn();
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
const button = () => screen.getByRole('button', { name: '3D view' });
const webgl = (works) => HTMLCanvasElement.prototype.getContext.mockImplementation(() => (works ? { getExtension: () => null } : null));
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
    expect(button()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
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

  it('stays flat where the browser has no WebGL2, with no message and no note about it', async () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    showCategory();
    await settle();

    expect(is3D()).toBe(false);
    expect(three.scenes).toHaveLength(0);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});

describe('the saved choice', () => {
  const save = (choice) => localStorage.setItem('dime-detective:3d:category', choice);
  const connection = (value) => Object.defineProperty(navigator, 'connection', { value, configurable: true });

  it('off: stays flat and downloads nothing', async () => {
    const downloaded = vi.fn();
    vi.doMock('../charts3d/Chart3D.jsx', () => {
      downloaded();
      return { default: () => null };
    });
    save('off');
    showCategory();
    await settle();

    expect(is3D()).toBe(false);
    expect(downloaded).not.toHaveBeenCalled();
  });

  it('on: 3D even with reduced motion, but without the animation', async () => {
    save('on');
    reducedMotion();
    showCategory();
    await until3D();

    expect(three.scenes.at(-1).animateIn).not.toHaveBeenCalled();
  });

  it('on: 3D even with data saver', async () => {
    save('on');
    connection({ saveData: true });
    showCategory();
    await until3D();
  });

  it('on, but no WebGL2: flat, without a message, and the choice is kept', async () => {
    save('on');
    webgl(false);
    showCategory();
    await settle();

    expect(is3D()).toBe(false);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(localStorage.getItem('dime-detective:3d:category')).toBe('on');
  });

  it('missing: follows shouldAutoStart, so reduced motion and data saver stay flat', async () => {
    connection({ saveData: true });
    const { unmount } = showCategory();
    await settle();
    expect(is3D()).toBe(false);
    unmount();

    connection(undefined);
    reducedMotion();
    showCategory();
    await settle();
    expect(is3D()).toBe(false);
  });

  it('the button saves the choice for that chart only, and turns 3D on without waiting', async () => {
    const user = userEvent.setup();
    connection({ saveData: true }); // doesn't start by itself
    showCategory();

    await user.click(button());
    await until3D();
    expect(localStorage.getItem('dime-detective:3d:category')).toBe('on');

    await user.click(button());
    expect(is3D()).toBe(false);
    expect(button()).toHaveAttribute('aria-pressed', 'false');
    expect(localStorage.getItem('dime-detective:3d:category')).toBe('off');
    expect(localStorage.getItem('dime-detective:3d:trend')).toBeNull();
    expect(three.scenes.at(-1).dispose).toHaveBeenCalled();
  });
});

// The automatic start can still be waiting for an idle moment when the user decides.
describe('the button while the automatic start is waiting', () => {
  let waiting;
  beforeEach(() => {
    waiting = new Map();
    let id = 0;
    vi.stubGlobal('requestIdleCallback', (run) => {
      id += 1;
      waiting.set(id, run);
      return id;
    });
    vi.stubGlobal('cancelIdleCallback', (handle) => waiting.delete(handle));
  });
  const becomeIdle = () => act(async () => [...waiting.values()].forEach((run) => run()));

  it('on and off again: stays off when the browser becomes idle', async () => {
    showCategory();
    expect(waiting.size).toBe(1);
    await userEvent.click(button());
    await userEvent.click(button());
    expect(localStorage.getItem('dime-detective:3d:category')).toBe('off');

    await becomeIdle();
    await settle();

    expect(is3D()).toBe(false);
    expect(button()).toHaveAttribute('aria-pressed', 'false');
    expect(document.querySelector('.chart-frame__canvas')).toBeNull();
  });

  it('a failed start from the button is not tried again behind the user', async () => {
    three.createBarScene = vi.fn(() => {
      throw new Error('no context');
    });
    showCategory();
    await userEvent.click(button());
    expect(await screen.findByText(NOTE)).toBeInTheDocument();

    await becomeIdle();
    await settle();

    expect(three.createBarScene).toHaveBeenCalledTimes(1);
  });

  it('nobody pressed anything: it starts', async () => {
    showCategory();
    await becomeIdle();
    await until3D();
  });
});

describe('falling back to the flat chart', () => {
  const startsByItself = async () => {
    showCategory();
    await until3D();
  };
  const startsFromButton = async () => {
    vi.stubGlobal('requestIdleCallback', () => 0); // never starts by itself
    showCategory();
    await userEvent.click(button());
  };
  const fail = () => {
    three.createBarScene = () => {
      throw new Error('no context');
    };
  };

  it('setup fails: silent if 3D started by itself, a message if the user asked', async () => {
    fail();
    const { unmount } = showCategory();
    await settle();
    expect(is3D()).toBe(false);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    unmount();

    await startsFromButton();
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(is3D()).toBe(false);
    expect(localStorage.getItem('dime-detective:3d:category')).toBe('on'); // failing doesn't change the choice
  });

  it('no WebGL2 at all: pressing the button explains it', async () => {
    webgl(false);
    showCategory();
    await userEvent.click(button());
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(button()).toHaveAttribute('aria-pressed', 'false');
  });

  it('the download fails: flat, with a message only if the user asked', async () => {
    vi.doMock('../charts3d/Chart3D.jsx', () => {
      throw new Error('offline');
    });
    const { unmount } = showCategory();
    await settle();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    unmount();

    await startsFromButton();
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Spending by category' })).toBeInTheDocument();
  });

  it('the graphics context is lost', async () => {
    await startsByItself();
    const [scene] = three.scenes;

    act(() => scene.options.onLost());

    expect(is3D()).toBe(false);
    expect(scene.dispose).toHaveBeenCalled();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it('keeps keyboard focus: from a view button it moves to "3D view", and it is never taken from elsewhere', async () => {
    render(
      <>
        <CategoryChart categories={categories} totalCents={125000} />
        <button type="button">Elsewhere</button>
      </>,
    );
    await until3D();
    screen.getByRole('button', { name: 'Turn left' }).focus();
    act(() => three.scenes.at(-1).options.onLost());
    expect(button()).toHaveFocus();

    await userEvent.click(button());
    await until3D();
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    act(() => three.scenes.at(-1).options.onLost());
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  it('too slow: flat now, and it does not start by itself again this session', async () => {
    frameTime = Promise.resolve(51);
    const { unmount } = showCategory();
    await waitFor(() => expect(three.scenes).toHaveLength(1));
    await waitFor(() => expect(is3D()).toBe(false));
    expect(sessionStorage.getItem('dime-detective:3d-slow')).not.toBeNull();
    expect(localStorage.getItem('dime-detective:3d:category')).toBeNull();
    unmount();

    showCategory();
    await settle();
    expect(three.scenes).toHaveLength(1);
  });

  it.each([50, null])('an average of %s ms is not too slow', async (average) => {
    frameTime = Promise.resolve(average);
    await startsByItself();
    await settle();
    expect(is3D()).toBe(true);
    expect(sessionStorage.getItem('dime-detective:3d-slow')).toBeNull();
  });
});

describe('while 3D is on', () => {
  it('the view buttons turn in steps of 5, stop at 20, and "Front view" is straight on', async () => {
    const user = userEvent.setup();
    showCategory();
    await until3D();
    const [scene] = three.scenes;
    expect(scene.options.view).toEqual({ turn: 15, tilt: 12 });
    const press = (name) => user.click(screen.getByRole('button', { name }));

    await press('Turn left');
    expect(scene.setView).toHaveBeenLastCalledWith({ turn: 10, tilt: 12 });
    for (let i = 0; i < 4; i += 1) await press('Turn right');
    expect(scene.setView).toHaveBeenLastCalledWith({ turn: 20, tilt: 12 });
    await press('Front view');
    expect(scene.setView).toHaveBeenLastCalledWith({ turn: 0, tilt: 0 });
    for (let i = 0; i < 6; i += 1) await press('Turn left');
    expect(scene.setView.mock.lastCall[0].turn).toBe(-20);
  });

  it('the trend chart is turned or tilted, never both', async () => {
    const user = userEvent.setup();
    render(<TrendChart months={months} />);
    await until3D();
    const [scene] = three.scenes;
    for (const name of ['Turn right', 'Turn right', ...Array(6).fill('Turn left'), 'Front view', 'Turn right']) {
      await user.click(screen.getByRole('button', { name }));
    }

    const views = [scene.options.view, ...scene.setView.mock.calls.map(([view]) => view)];
    expect(views.filter(({ turn, tilt }) => turn !== 0 && tilt !== 0)).toEqual([]);
    expect(views.some(({ turn }) => turn > 0) && views.some(({ turn }) => turn < 0)).toBe(true);
  });

  it('works by keyboard alone', async () => {
    const user = userEvent.setup();
    showCategory();
    await until3D();

    await user.tab();
    expect(button()).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(three.scenes[0].setView).toHaveBeenLastCalledWith({ turn: 10, tilt: 12 });
  });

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
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});

describe('with the Motion setting', () => {
  const choose = async (motion) => {
    const { saveMotion } = await import('../lib/motion.js');
    act(() => saveMotion(motion));
  };

  it('On brings 3D and its animation to a device that asks for less motion, on the page already open', async () => {
    reducedMotion();
    showCategory();
    await settle();
    expect(is3D()).toBe(false);

    await choose('on');
    await until3D();
    expect(three.scenes[0].animateIn).toHaveBeenCalled();
  });

  it('On keeps 3D even when its opening animation was slow', async () => {
    frameTime = Promise.resolve(80);
    await choose('on');
    showCategory();
    await until3D();
    await settle();
    expect(is3D()).toBe(true);
    expect(sessionStorage).toHaveLength(0);
  });

  it('Off takes 3D away where it started by itself', async () => {
    showCategory();
    await until3D();
    await choose('off');
    await waitFor(() => expect(is3D()).toBe(false));
  });

  it('Off keeps 3D for someone who asked for it on this chart', async () => {
    localStorage.setItem('dime-detective:3d:category', 'on');
    showCategory();
    await until3D();
    await choose('off');
    await settle();
    expect(is3D()).toBe(true);
    expect(three.scenes).toHaveLength(1);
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

  it('months: a visible table with every amount, flat and 3D', async () => {
    render(<TrendChart months={months} />);
    const rows = () => within(screen.getByRole('table')).getAllByRole('row').map((row) => [...row.cells].map((cell) => cell.textContent));
    const expected = [
      ['Month', 'Income', 'Spending'],
      ['Oct 2026', '$3,000.00', '$1,500.00'],
      ['Nov 2026', '$0.00', '$1,250.00'],
    ];
    expect(rows()).toEqual(expected);

    await until3D();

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
});
