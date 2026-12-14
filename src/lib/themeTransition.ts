import type { ThemeMode } from "../App";

// A theme switch from the header toggle opens the new theme as a circle from the middle of the viewport until it
// covers the farthest corner. The browser freezes the old page as a picture underneath, and the live new page is
// clipped by the growing circle above it (see the theme-circle rules in effects.css).
//
// Only the toggle uses this. One switch runs at a time: clicks that arrive while one is preparing or playing are
// dropped, so nothing queues up and replays.

type Preparer = (next: ThemeMode) => Promise<void> | void;

type ViewTransitionLike = { finished: Promise<void> };
type DocumentWithViewTransition = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

const PREPARE_LIMIT_MS = 300;
const SWITCHING_CLASS = "theme-circle-switching";

// The old page under the circle is a still picture, so anything moving there (the /systems models, their fans and
// gauges) would stop for the whole reveal. Layers marked data-theme-live look the same in both themes; each visible one
// gets its own transition group that shows the live page throughout (theme-live rules in effects.css).
const LIVE_LIMIT = 4;

function fullyShown(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height || box.bottom <= 0 || box.right <= 0 || box.top >= window.innerHeight || box.left >= window.innerWidth) return false;
  if (getComputedStyle(element).visibility === "hidden") return false;
  // A captured layer leaves its ancestors' opacity behind. Skip one that is fading or hidden by a parent, so it
  // cannot appear at full strength; it stays in the still picture as before.
  let opacity = 1;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none") return false;
    opacity *= Number(style.opacity);
  }
  return opacity > 0.98;
}

function nameLiveLayers() {
  const layers = [...document.querySelectorAll<HTMLElement>("[data-theme-live]")].filter(fullyShown).slice(0, LIVE_LIMIT);
  layers.forEach((layer, index) => { layer.style.viewTransitionName = `theme-live-${index + 1}`; });
  return () => layers.forEach((layer) => { layer.style.viewTransitionName = ""; });
}

const preparers = new Set<Preparer>();
let busy = false;

/** Lets a component get ready for the next theme (e.g. decode a picture) before the circle starts. */
export function registerThemePreparer(preparer: Preparer) {
  preparers.add(preparer);
  return () => { preparers.delete(preparer); };
}

function prepare(next: ThemeMode) {
  if (preparers.size === 0) return Promise.resolve();
  const ready = Promise.all([...preparers].map((preparer) => {
    try {
      return Promise.resolve(preparer(next)).catch(() => undefined);
    } catch {
      return undefined;
    }
  }));
  return Promise.race([ready, new Promise((resolve) => window.setTimeout(resolve, PREPARE_LIMIT_MS))]).then(() => undefined);
}

function canAnimate() {
  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition !== "function") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  // The desk page plays its own wipe when the theme changes.
  if (document.documentElement.classList.contains("desk-route-root")) return false;
  return true;
}

/**
 * Applies `apply` (which must update the theme synchronously, e.g. through flushSync) with the circle reveal when
 * possible, or right away otherwise. Returns false when the request was ignored because a switch is still running.
 */
export function switchThemeWithCircle(next: ThemeMode, apply: () => void): boolean {
  if (busy) return false;
  if (!canAnimate()) {
    apply();
    return true;
  }

  busy = true;
  const root = document.documentElement;
  let unnameLive = () => {};
  const release = () => {
    unnameLive();
    root.classList.remove(SWITCHING_CLASS);
    busy = false;
  };

  void prepare(next).then(() => {
    if (!canAnimate()) {
      apply();
      release();
      return;
    }
    const radius = Math.ceil(Math.hypot(window.innerWidth / 2, window.innerHeight / 2));
    root.style.setProperty("--theme-circle-radius", `${radius}px`);
    root.classList.add(SWITCHING_CLASS);
    unnameLive = nameLiveLayers();
    try {
      const transition = (document as DocumentWithViewTransition).startViewTransition!(apply);
      transition.finished.catch(() => undefined).then(release);
    } catch {
      apply();
      release();
    }
  });
  return true;
}
