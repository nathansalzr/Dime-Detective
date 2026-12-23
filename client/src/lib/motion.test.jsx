import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MotionOptions from '../components/MotionOptions.jsx';
import { applyMotion, followMotion, loadMotion, motionAllowed, saveMotion } from './motion.js';
import { pointerTilt } from './pointerTilt.js';

const root = document.documentElement;

// A device whose setting can change while the page is open.
function device(reduced) {
  const listeners = new Set();
  const query = {
    matches: reduced,
    addEventListener: (_, listener) => listeners.add(listener),
    removeEventListener: (_, listener) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return (next) => {
    query.matches = next;
    listeners.forEach((listener) => listener());
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  saveMotion('device'); // also forgets a choice that couldn't be saved
  localStorage.clear();
  vi.unstubAllGlobals();
  delete root.dataset.motion;
});

describe('the Motion setting', () => {
  it.each([
    ['device', false, true],
    ['device', true, false],
    ['on', true, true],
    ['off', false, false],
  ])('%s, on a device that asks for less motion: %s -> moves: %s', (choice, reduced, moves) => {
    device(reduced);
    saveMotion(choice);
    expect(motionAllowed()).toBe(moves);
    expect(root.dataset.motion).toBe(moves ? 'on' : 'off');
  });

  it('follows the device until something is chosen, and ignores an unknown saved value', () => {
    device(true);
    localStorage.setItem('dime-detective:motion', 'sideways');
    expect(loadMotion()).toBe('device');
    applyMotion();
    expect(root.dataset.motion).toBe('off');
  });

  it('still works for this visit when nothing can be saved', () => {
    device(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    saveMotion('on');
    expect(motionAllowed()).toBe(true);
  });

  it('can be chosen by keyboard, says why it is off, and is remembered', async () => {
    device(true);
    render(<MotionOptions />);
    expect(screen.getByRole('group', { name: 'Motion and 3D effects' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Match my device' })).toBeChecked();
    expect(screen.getByText(/Your device asks for less motion/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.tab();
    await user.keyboard('{ArrowRight}');

    expect(screen.getByRole('radio', { name: 'On' })).toBeChecked();
    expect(screen.queryByText(/Your device asks/)).not.toBeInTheDocument();
    expect(root.dataset.motion).toBe('on');
    expect(localStorage.getItem('dime-detective:motion')).toBe('on');
  });

  it('two copies of the setting stay the same', async () => {
    device(false);
    render(
      <>
        <MotionOptions />
        <MotionOptions />
      </>,
    );
    await userEvent.click(screen.getAllByRole('radio', { name: 'Off' })[0]);
    expect(screen.getAllByRole('radio', { name: 'Off' }).map((radio) => radio.checked)).toEqual([true, true]);
  });

  it('follows the device and other tabs on pages without the setting', () => {
    const change = device(false);
    const stop = followMotion();
    expect(root.dataset.motion).toBe('on');
    change(true);
    expect(root.dataset.motion).toBe('off');
    localStorage.setItem('dime-detective:motion', 'on');
    window.dispatchEvent(new Event('storage'));
    expect(root.dataset.motion).toBe('on');
    stop();
  });

  it('follows the device while the page is open', () => {
    const change = device(false);
    render(<MotionOptions />);
    act(() => change(true));
    expect(root.dataset.motion).toBe('off');
    expect(screen.getByText(/Your device asks/)).toBeInTheDocument();
  });
});

describe('cards that lean toward the mouse', () => {
  const card = () => {
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ left: 100, top: 100, width: 200, height: 100 });
    return element;
  };
  const move = (element, over) => pointerTilt.onPointerMove({ currentTarget: element, pointerType: 'mouse', clientX: 300, clientY: 100, ...over });
  const lean = (element) => [element.style.getPropertyValue('--px'), element.style.getPropertyValue('--py')];

  it('knows where the mouse is, and lies flat again after it leaves', () => {
    device(false);
    const element = card();
    move(element);
    expect(lean(element)).toEqual(['1.000', '-1.000']);
    pointerTilt.onPointerLeave({ currentTarget: element });
    expect(lean(element)).toEqual(['0.000', '0.000']);
  });

  it('stays flat for touch, and with motion off', () => {
    device(false);
    const element = card();
    move(element, { pointerType: 'touch' });
    saveMotion('off');
    move(element);
    expect(lean(element)).toEqual(['', '']);
  });
});
