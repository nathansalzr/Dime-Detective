import { useSyncExternalStore } from 'react';

// The Motion setting: follow the device, always on, or always off. It is kept per browser,
// not on the account: how much movement is comfortable depends on the screen in front of you.
// The answer is put on <html data-motion="on|off">. Stylesheets only move things under
// [data-motion='on'], and the 3D charts ask motionAllowed().
export const MOTION_CHOICES = [
  { id: 'device', label: 'Match my device' },
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
];

const STORAGE_KEY = 'dime-detective:motion';
const QUERY = '(prefers-reduced-motion: reduce)';
const isChoice = (value) => MOTION_CHOICES.some(({ id }) => id === value);

const deviceQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null);

let unsaved = null; // the choice when storage is blocked: it still applies until the page is left

export function loadMotion() {
  if (unsaved) return unsaved;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isChoice(saved) ? saved : 'device';
  } catch {
    return 'device';
  }
}

export function motionAllowed() {
  const choice = loadMotion();
  return choice === 'device' ? !deviceQuery()?.matches : choice === 'on';
}

export function applyMotion() {
  document.documentElement.dataset.motion = motionAllowed() ? 'on' : 'off';
}

const listeners = new Set();
function changed() {
  applyMotion();
  listeners.forEach((listener) => listener());
}

export function saveMotion(choice) {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
    unsaved = null;
  } catch {
    unsaved = choice;
  }
  changed();
}

// Also follows the device setting and other tabs while the page is open.
function subscribe(listener) {
  const query = deviceQuery();
  if (listeners.size === 0) {
    query?.addEventListener?.('change', changed);
    window.addEventListener('storage', changed);
    stopListening = () => {
      query?.removeEventListener?.('change', changed);
      window.removeEventListener('storage', changed);
    };
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopListening();
  };
}
let stopListening = () => {};

// Once, at the start: sets data-motion and keeps it right on every page, also those that
// don't show the setting.
export function followMotion() {
  applyMotion();
  return subscribe(() => {});
}

export const useMotionChoice = () => useSyncExternalStore(subscribe, loadMotion);
export const useMotionAllowed = () => useSyncExternalStore(subscribe, motionAllowed);
