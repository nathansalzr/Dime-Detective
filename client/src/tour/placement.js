// Where the tour's spotlight and card go. Only arithmetic, so it can be tested without a
// browser. All sizes are in pixels; `target` is measured from the top of the document, and
// `view` and `card` are the sizes of the screen and the card.
export const EDGE = 12; // the least distance to the edge of the screen
const PAD = 8; // room between the element and its outline
const GAP = 16; // between the outline and the card
const LEAST = 24; // an outline lower than this points at nothing

const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

function plan({ target, card, view, sheet }) {
  const left = Math.max(target.left - PAD, EDGE / 2);
  const right = Math.min(target.left + target.width + PAD, view.width - EDGE / 2);
  const needed = GAP + card.width + EDGE;
  // beside the element where it fits, and otherwise below it
  let side = 'below';
  if (!sheet && view.width - right >= needed) side = 'right';
  else if (!sheet && left >= needed) side = 'left';
  // the lowest the outline may reach, which keeps the card's own place free
  const floor = side === 'below' ? view.height - card.height - GAP - (sheet ? 0 : EDGE) : view.height - EDGE;
  return { left, right, side, floor, height: target.height + PAD * 2 };
}

// How far the page should be scrolled: the element (with the card below it) in the middle, or
// its top at the top of the screen when it is too tall for that.
export function scrollFor(options) {
  const { floor, height } = plan(options);
  const top = EDGE + Math.max(0, floor - EDGE - height) / 2;
  return Math.max(0, Math.round(options.target.top - PAD - top));
}

export function centred(card, view) {
  return {
    left: Math.max(EDGE, Math.round((view.width - card.width) / 2)),
    top: Math.max(EDGE, Math.round((view.height - card.height) / 2)),
  };
}

// The outline (only the part of the element that is in view and clear of the card) and the
// card, with the page scrolled to `scroll`.
export function arrange(options, scroll) {
  const { target, card, view } = options;
  const { left, right, side, floor, height } = plan(options);
  const y = target.top - PAD - scroll;
  const top = Math.max(y, EDGE / 2);
  const bottom = Math.min(y + height, floor);
  if (bottom - top < LEAST || right - left < LEAST) return { spot: null, card: centred(card, view) };

  const lowest = Math.max(EDGE, view.height - card.height - EDGE);
  const beside = { right: right + GAP, left: left - GAP - card.width }[side];
  return {
    spot: { left: Math.round(left), top: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top) },
    card: {
      left: Math.round(beside ?? clamp(left, EDGE, Math.max(EDGE, view.width - card.width - EDGE))),
      top: Math.round(clamp(beside === undefined ? bottom + GAP : (top + bottom - card.height) / 2, EDGE, lowest)),
    },
  };
}
