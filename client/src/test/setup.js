import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

// jsdom knows <dialog> but not its methods. This stand-in opens and closes it; what the
// browser adds (focus kept inside, Escape) is checked by hand.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.returnFocus = document.activeElement;
    this.setAttribute('open', '');
    this.querySelector('button, a, input')?.focus();
  };
  HTMLDialogElement.prototype.close = function close() {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.returnFocus?.focus();
    this.dispatchEvent(new Event('close'));
  };
}

// Unmount whatever the previous test rendered so tests don't leak into each other.
afterEach(() => {
  cleanup();
});
