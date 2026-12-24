import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import GuideScene from '../guide3d/GuideScene.jsx';
import { motionAllowed } from '../lib/motion.js';
import { arrange, centred, scrollFor } from './placement.js';
import { stopOnPage, TOUR_STOPS } from './tourStops.js';
import '../styles/tour.css';

const LOOK_EVERY = 100; // ms between two looks at the element
const DIM_AFTER = 300; // no element yet: stop lighting the previous place
const GIVE_UP_AFTER = 4000; // still none: show the card on its own
const SCROLL_REST = 150; // the page has stopped scrolling after this long without a change
const SHEET_BELOW = 40; // rem; narrower than this, the card is a sheet at the bottom

// The element's place in the document as the layout has it. getBoundingClientRect would give
// where it is drawn, and a page that is still swinging in is drawn somewhere else.
function placeInDocument(element) {
  let top = 0;
  let left = 0;
  for (let node = element; node; node = node.offsetParent) {
    top += node.offsetTop + (node === element ? 0 : node.clientTop);
    left += node.offsetLeft + (node === element ? 0 : node.clientLeft);
  }
  // the Case Files folder has its name on a tab that sticks out above it
  const first = element.firstElementChild;
  const above = first?.offsetParent === element ? Math.max(0, -first.offsetTop) : 0;
  return { top: top - above, left, width: element.offsetWidth, height: element.offsetHeight + above };
}

// The guided tour: it goes through the real pages, lights up one element at a time and
// explains it on a card. Layout shows it while the account's stage is 'tour'. Like the menu it
// is a native modal <dialog>, so focus stays inside, the page behind can't be used, and
// Escape closes it. Ending it in any way saves 'done'.
export default function Tour() {
  const { setOnboarding } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState(null); // { sheet, spot, card }
  const dialogRef = useRef(null);
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const ended = useRef(false);
  const shownPath = useRef(pathname);
  const search = useRef(null); // about the current stop: when it began and where it scrolled to
  const id = useId();

  const stop = TOUR_STOPS[index];
  const isLast = index === TOUR_STOPS.length - 1;

  function end() {
    if (ended.current) return;
    ended.current = true;
    setOnboarding('done');
  }

  const go = (step) => setIndex((i) => Math.max(0, Math.min(i + step, TOUR_STOPS.length - 1)));

  const handleClose = useEffectEvent(() => {
    // React's development mode opens, closes and opens again; that old close is not the user's
    if (!dialogRef.current?.open) end();
  });

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const root = document.documentElement;
    const onClose = () => handleClose();
    root.dataset.touring = 'on';
    dialog.showModal();
    dialog.addEventListener('close', onClose);
    nextRef.current.focus();
    return () => {
      // first, so that going away for another reason (a session that ended) saves nothing
      dialog.removeEventListener('close', onClose);
      delete root.dataset.touring;
      dialog.close();
    };
  }, []);

  // On the window, not the dialog: after a click beside the card nothing in it has the focus.
  const handleKey = useEffectEvent((event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return; // Alt+Left is the browser's Back
    if (event.key === 'ArrowRight') go(1);
    else if (event.key === 'ArrowLeft') go(-1);
  });

  useEffect(() => {
    const onKey = (event) => handleKey(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openPage = useEffectEvent(() => {
    if (pathname !== stop.path) navigate(stop.path);
    // Back and Skip tour are not on every stop, and a button that goes away takes the focus along
    if (!dialogRef.current.contains(document.activeElement)) nextRef.current.focus();
  });

  useEffect(() => openPage(), [index]);

  // The browser's Back or Forward changed the page: go on from the stop there, or end the tour
  // on a page it doesn't visit. After quick clicks a page of the tour itself can arrive late;
  // that one is no POP, and the right one follows.
  const followBrowser = useEffectEvent(() => {
    if (navigationType !== 'POP' || pathname === stop.path) return;
    const there = stopOnPage(pathname, index);
    if (there === -1) end();
    else setIndex(there);
  });

  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    followBrowser();
  }, [pathname]);

  // Finds the element, scrolls to it and puts the spotlight and the card in place.
  const look = useEffectEvent(() => {
    const dialog = dialogRef.current;
    const root = document.documentElement;
    const now = Date.now();
    const view = { width: dialog.clientWidth || window.innerWidth, height: dialog.clientHeight || window.innerHeight };
    const sheet = view.width < SHEET_BELOW * (parseFloat(getComputedStyle(root).fontSize) || 16);
    const card = { width: cardRef.current.offsetWidth, height: cardRef.current.offsetHeight };
    const show = (next) => setLayout((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    const scrollTo = (top) => {
      const most = Math.max(0, root.scrollHeight - root.clientHeight);
      const wanted = Math.min(top, most);
      if (search.current.scroll === wanted) return;
      search.current.scroll = wanted;
      search.current.movedAt = now;
      if (Math.abs(root.scrollTop - wanted) > 1) root.scrollTo?.({ top: wanted, behavior: motionAllowed() ? 'smooth' : 'instant' });
    };

    const here = pathname === stop.path;
    const element = here && stop.marker ? document.querySelector(`[data-tour="${stop.marker}"]`) : null;
    if (element) {
      const options = { target: placeInDocument(element), card, view, sheet };
      scrollTo(scrollFor(options));
      if (root.scrollTop !== search.current.seen) {
        search.current.seen = root.scrollTop;
        search.current.movedAt = now;
      }
      // while the page is on its way, aim at where it will stop
      const resting = now - search.current.movedAt >= SCROLL_REST;
      show({ sheet, ...arrange(options, resting ? root.scrollTop : search.current.scroll) });
      return;
    }

    const alone = { sheet, spot: null, card: centred(card, view) };
    if (here && !stop.marker) {
      scrollTo(0);
      show(alone);
    } else if (now - search.current.since >= GIVE_UP_AFTER) {
      show(alone);
    } else {
      // on its way: the card waits where it is
      const dim = now - search.current.since >= DIM_AFTER;
      setLayout((old) => (old ? (dim && old.spot ? { ...old, spot: null } : old) : alone));
    }
  });

  // Looks again and again instead of observing one element: pages swing in, charts load, and
  // the dashboard replaces a marked element when its numbers arrive.
  useLayoutEffect(() => {
    // a new page starts at its top, also when the previous one was scrolled down
    if (search.current?.path !== pathname) document.documentElement.scrollTop = 0;
    search.current = { path: pathname, since: Date.now(), scroll: null, movedAt: 0, seen: null };
    const again = () => look();
    again();
    const timer = setInterval(again, LOOK_EVERY);
    window.addEventListener('resize', again);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', again);
    };
  }, [index, pathname]);

  const spot = layout?.spot;
  return (
    <dialog ref={dialogRef} className="tour" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      {/* without an element it closes to a point in the middle, and everything is dim */}
      <div className={`tour__spot${spot ? '' : ' tour__spot--none'}`} style={spot ?? undefined} />
      <div
        ref={cardRef}
        className={`tour__card tour__card--${layout?.sheet ? 'sheet' : 'free'}`}
        // the turn plays once per name, so two equal ones take turns (tour.css)
        data-turn={index % 2}
        style={layout && !layout.sheet ? layout.card : undefined}
      >
        <div className="tour__scene">
          <GuideScene object={stop.object} />
        </div>
        {/* Opening the dialog reads the first stop. After that the focus stays on the button
            and this region reads each new stop, once and as a whole. */}
        <div className="tour__words" aria-live="polite" aria-atomic="true">
          <p className="tour__count">
            Stop {index + 1} of {TOUR_STOPS.length}
          </p>
          <h2 id={`${id}-title`}>{stop.title}</h2>
          <p id={`${id}-text`}>{stop.text}</p>
        </div>
        <div className="tour__actions">
          {!isLast && (
            <button type="button" className="tour__skip" onClick={end}>
              Skip tour
            </button>
          )}
          {index > 0 && (
            <button type="button" className="btn btn--ghost" onClick={() => go(-1)}>
              Back
            </button>
          )}
          {/* the second half of a double-click on Next must not end the tour unread */}
          <button ref={nextRef} type="button" className="btn btn--primary" onClick={(event) => (isLast ? event.detail < 2 && end() : go(1))}>
            {isLast ? 'Start using Dime Detective' : 'Next'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
