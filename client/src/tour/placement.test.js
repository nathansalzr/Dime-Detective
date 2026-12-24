import { describe, it, expect } from 'vitest';
import { arrange, EDGE, scrollFor } from './placement.js';

const desktopCard = { width: 400, height: 250 };
const views = [
  ['a phone', { view: { width: 360, height: 640 }, card: { width: 360, height: 270 }, sheet: true }],
  ['a tablet', { view: { width: 768, height: 1024 }, card: desktopCard, sheet: false }],
  ['a laptop', { view: { width: 1280, height: 720 }, card: desktopCard, sheet: false }],
  ['a wide screen', { view: { width: 1920, height: 1080 }, card: desktopCard, sheet: false }],
];
const heights = [['a low', 120], ['a middling', 380], ['a very tall', 2400]];
const cases = views.flatMap(([screen, options]) => heights.flatMap(([size, height]) => [90, 1500].map((top) => [size, top, screen, height, options])));

// The element is as wide as the page: 66rem at most, with 16px on both sides.
const targetIn = (view, top, height) => {
  const width = Math.min(view.width, 1056) - 32;
  return { top, height, width, left: (view.width - width) / 2 };
};

describe('where the spotlight and the card go', () => {
  it.each(cases)('%s element at %i on %s: both are on screen and the card covers nothing', (_size, top, _screen, height, base) => {
    const options = { ...base, target: targetIn(base.view, top, height) };
    const { spot, card } = arrange(options, scrollFor(options));
    const { view } = base;

    expect(spot.height).toBeGreaterThan(80);
    expect(spot.top).toBeGreaterThanOrEqual(0);
    expect(spot.left).toBeGreaterThanOrEqual(0);
    expect(spot.left + spot.width).toBeLessThanOrEqual(view.width);
    if (base.sheet) {
      expect(spot.top + spot.height).toBeLessThan(view.height - base.card.height);
      return;
    }
    expect(card.left).toBeGreaterThanOrEqual(EDGE);
    expect(card.top).toBeGreaterThanOrEqual(EDGE);
    expect(card.left + base.card.width).toBeLessThanOrEqual(view.width - EDGE);
    expect(card.top + base.card.height).toBeLessThanOrEqual(view.height - EDGE);
    const apart =
      card.left >= spot.left + spot.width || card.left + base.card.width <= spot.left || card.top >= spot.top + spot.height || card.top + base.card.height <= spot.top;
    expect(apart).toBe(true);
  });

  it('puts the card beside the element when there is room, on either side', () => {
    const view = { width: 1000, height: 700 };
    const at = (left) => arrange({ view, card: desktopCard, sheet: false, target: { top: 200, left, width: 400, height: 200 } }, 0).card;
    expect(at(20).left).toBeGreaterThan(420);
    expect(at(580).left + desktopCard.width).toBeLessThan(580);
  });

  it('centres the card when the element is scrolled out of view', () => {
    const [, { view, card }] = views[2];
    const { spot, card: place } = arrange({ view, card, sheet: false, target: targetIn(view, 100, 100) }, 900);
    expect(spot).toBeNull();
    expect(place).toEqual({ left: 440, top: 235 });
  });
});
