/**
 * Motion helpers (PHASE-R R5.4): the page rise, the sliding nav highlight and the loading bar.
 * Everything here turns instant under `prefers-reduced-motion` (the global rule in globals.css
 * cuts CSS animations; the scripted ones check `reducedMotion()`).
 */

/** Routes that cover the whole screen with a fixed layer (the exam runner). A rising wrapper would
 *  become that layer's containing block for the length of the animation, so they don't rise. */
const STILL_ROUTES = ["/exams/attempt/"];

/** Whether a page at this path gets the short rise/fade when it opens. */
export function pageRises(pathname: string): boolean {
  return !STILL_ROUTES.some((prefix) => pathname.startsWith(prefix));
}

export type PillBox = { x: number; y: number; w: number; h: number };

/** FLIP for the nav highlight: the transform that puts the new highlight where the old one was.
 *  Null when nothing moved or a box has no size (hidden drawer, first paint). */
export function pillFrom(prev: PillBox, next: PillBox): string | null {
  if (!prev.w || !prev.h || !next.w || !next.h) return null;
  const dx = prev.x - next.x;
  const dy = prev.y - next.y;
  const sx = prev.w / next.w;
  const sy = prev.h / next.h;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return null;
  const r = (n: number, d = 2) => Number(n.toFixed(d));
  return `translate(${r(dx, 1)}px, ${r(dy, 1)}px) scale(${r(sx, 3)}, ${r(sy, 3)})`;
}

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

const boxOf = (el: HTMLElement): PillBox => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });

/**
 * A ref for a nav or tab list whose current item paints its highlight on `::before` (the
 * `ds-pill` class). When the current item changes, the new highlight starts where the old one was
 * and slides over, so it reads as one highlight moving. Works for `aria-current="page"` links and
 * `aria-selected` / `data-state="active"` tabs; each list keeps its own state (React 19 ref cleanup).
 */
function slidingPill(selector: string) {
  return (root: HTMLElement | null) => {
    if (!root) return;
    let last: { el: HTMLElement; box: PillBox } | null = null;
    const sync = () => {
      const el = root.querySelector<HTMLElement>(selector);
      if (!el) {
        last = null;
        return;
      }
      const box = boxOf(el);
      const prev = last;
      last = { el, box };
      if (!prev || prev.el === el || reducedMotion()) return;
      // Measure the old item now: the list may have moved since it was current (data above it loaded).
      const from = pillFrom(prev.el.isConnected ? boxOf(prev.el) : prev.box, box);
      if (!from || typeof el.animate !== "function") return;
      try {
        el.animate(
          [{ transform: from, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }],
          { duration: 340, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", pseudoElement: "::before" },
        );
      } catch {
        // No pseudo-element animation here: the highlight just jumps.
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-selected", "data-state"] });
    return () => observer.disconnect();
  };
}

export const pillOnCurrent = slidingPill('[aria-current="page"]');
export const pillOnSelected = slidingPill('[aria-selected="true"]');
/** The phone dock: a page link, or «المزيد» standing for the page under it (`aria-current="true"`). */
export const pillOnDock = slidingPill('.ds-pill:is([aria-current="page"], [aria-current="true"])');

/*
 * Card → hero (PHASE-R R5.4, "FLIP as in the prototypes": design v2 Main / Lessons `hero`). Clicking a
 * card remembers where it was; when the opened page's hero mounts (after its data loads, so React's
 * <ViewTransition> can't pair them) it starts in the card's box and grows into place. Card and hero
 * share a `morphName`. Only within a few seconds of the click; never under reduced motion.
 */
export const morphName = (kind: "lesson" | "group" | "student" | "exam" | "report", id: number) => `${kind}-${id}`;

const FRESH_MS = 3000;
let opened: { name: string; box: PillBox; at: number } | null = null;
const clicks = new Map<string, (e: { currentTarget: Element }) => void>();
const heroes = new Map<string, (el: HTMLElement | null) => void>();
const rectOf = (el: Element): PillBox => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/** The card's onClick (stable per name). */
export function morphCard(name: string) {
  let fn = clicks.get(name);
  if (!fn) {
    fn = (e) => {
      opened = { name, box: rectOf(e.currentTarget), at: Date.now() };
    };
    clicks.set(name, fn);
  }
  return fn;
}

/** The hero's ref (stable per name). */
export function morphHero(name: string) {
  let fn = heroes.get(name);
  if (!fn) {
    fn = (el) => {
      if (!el || opened?.name !== name) return;
      const card = opened;
      opened = null;
      if (Date.now() - card.at > FRESH_MS || reducedMotion() || typeof el.animate !== "function") return;
      const from = pillFrom(card.box, rectOf(el));
      if (!from) return;
      el.animate(
        [{ transform: from, transformOrigin: "0 0", opacity: 0.6 }, { transform: "none", transformOrigin: "0 0", opacity: 1 }],
        { duration: 460, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    };
    heroes.set(name, fn);
  }
  return fn;
}
