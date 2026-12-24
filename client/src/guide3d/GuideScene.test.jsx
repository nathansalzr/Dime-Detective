import { StrictMode } from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canShow3D } from '../charts3d/support.js';
import { saveMotion } from '../lib/motion.js';
import GuideScene, { GUIDE_OBJECTS } from './GuideScene.jsx';
import { createStage } from './stage3d.js';

vi.mock('../charts3d/support.js', () => ({ canShow3D: vi.fn() }));
vi.mock('./stage3d.js', () => ({ createStage: vi.fn() }));

let stages;
const scene = () => document.querySelector('.guide-scene');
const in3D = () => waitFor(() => expect(scene()).toHaveAttribute('data-view', '3d'));

beforeEach(() => {
  stages = [];
  canShow3D.mockReturnValue(true);
  createStage.mockReset().mockImplementation((host, options) => {
    const stage = { host, options };
    for (const name of ['show', 'resize', 'recolor', 'setMoving', 'lean', 'dispose']) stage[name] = vi.fn();
    stages.push(stage);
    return stage;
  });
  saveMotion('on');
});
afterEach(() => {
  act(() => saveMotion('device'));
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('GuideScene without 3D', () => {
  it.each(GUIDE_OBJECTS)('draws %s flat', (object) => {
    canShow3D.mockReturnValue(false);
    render(<GuideScene object={object} />);
    expect(scene()).toHaveAttribute('data-object', object);
    expect(scene()).toHaveAttribute('data-view', 'flat');
    expect(scene()).toHaveAttribute('aria-hidden', 'true');
    expect(scene().querySelector(object === 'dime' ? '.coin' : '.guide-scene__drawing > *')).not.toBeNull();
    expect(createStage).not.toHaveBeenCalled();
  });

  it('goes flat when the scene cannot be set up', async () => {
    createStage.mockImplementation(() => {
      throw new Error('no WebGL');
    });
    render(<GuideScene object="gear" />);
    await waitFor(() => expect(scene()).toHaveAttribute('data-view', 'flat'));
    expect(scene().querySelector('.guide-scene__drawing')).not.toBeNull();
  });

  it('goes flat, and cleans up, when the scene fails later', async () => {
    render(<GuideScene object="gear" />);
    await in3D();
    act(() => stages[0].options.onFail());
    expect(scene()).toHaveAttribute('data-view', 'flat');
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
  });
});

describe('GuideScene in 3D', () => {
  it('passes object changes on to the same scene', async () => {
    const { rerender } = render(<GuideScene object="dime" />);
    await in3D();
    expect(stages[0].show).toHaveBeenLastCalledWith('dime');
    rerender(<GuideScene object="goal" />);
    expect(stages[0].show).toHaveBeenLastCalledWith('goal');
    expect(stages).toHaveLength(1);
  });

  it('starts with the object wanted by the time 3D has loaded', async () => {
    const { rerender } = render(<GuideScene object="dime" />);
    rerender(<GuideScene object="coins" />);
    await in3D();
    expect(stages[0].show.mock.calls[0]).toEqual(['coins']);
  });

  it('tells the scene about the Motion setting, also when it changes', async () => {
    saveMotion('off');
    render(<GuideScene object="dime" />);
    await in3D();
    expect(stages[0].options.moving).toBe(false);
    act(() => saveMotion('on'));
    expect(stages[0].setMoving).toHaveBeenLastCalledWith(true);
    act(() => saveMotion('off'));
    expect(stages[0].setMoving).toHaveBeenLastCalledWith(false);
  });

  it('follows the theme', async () => {
    render(<GuideScene object="dime" />);
    await in3D();
    document.documentElement.dataset.theme = 'dracula';
    await waitFor(() => expect(stages[0].recolor).toHaveBeenCalled());
  });

  it('leans with a mouse over its parent, but not with a finger', async () => {
    const { container } = render(<GuideScene object="dime" />);
    await in3D();
    scene().getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
    const move = (pointerType) => {
      const event = new MouseEvent('pointermove', { bubbles: true, clientX: 150, clientY: 0 });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      fireEvent(container, event);
    };
    move('touch');
    expect(stages[0].lean).not.toHaveBeenCalled();
    move('mouse');
    expect(stages[0].lean).toHaveBeenLastCalledWith(0.5, -1);
    fireEvent(container, new MouseEvent('pointerleave'));
    expect(stages[0].lean).toHaveBeenLastCalledWith(0, 0);
  });

  it('cleans up when it leaves the page, also before 3D has loaded', async () => {
    const early = render(<GuideScene object="dime" />);
    early.unmount();
    const { unmount } = render(<GuideScene object="dime" />);
    await in3D();
    expect(stages).toHaveLength(1);
    unmount();
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('keeps one scene in StrictMode', async () => {
    render(
      <StrictMode>
        <GuideScene object="dime" />
      </StrictMode>,
    );
    await in3D();
    expect(stages.filter((stage) => stage.dispose.mock.calls.length === 0)).toHaveLength(1);
  });
});
