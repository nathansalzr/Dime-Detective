import { motionAllowed } from './motion.js';

// Tells the stylesheet where the mouse is over an element: --px and --py run from -1 to 1,
// with 0 in the middle. styles/depth.css turns them into a small tilt. Put the handlers on a
// parent that stays still: an element that tilts under the mouse can slip away from it.
function place(element, x, y) {
  element.style.setProperty('--px', x.toFixed(3));
  element.style.setProperty('--py', y.toFixed(3));
}

export const pointerTilt = {
  onPointerMove(event) {
    if (event.pointerType === 'touch' || !motionAllowed()) return;
    const element = event.currentTarget;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return;
    place(element, ((event.clientX - box.left) / box.width) * 2 - 1, ((event.clientY - box.top) / box.height) * 2 - 1);
  },
  onPointerLeave(event) {
    place(event.currentTarget, 0, 0);
  },
};
