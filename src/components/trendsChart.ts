// src/components/trendsChart.ts
// What the Trends charts share: measuring their width, month ticks, and the
// scrub behaviour that makes each one a slider.
import type React from "react";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";

export const FALLBACK_W = 320; // jsdom has no layout
export const DAY = 86_400_000;
export const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Bleeding and cramping strips: a label row, the plot, a month row. Only an
 *  empty chart has the label row; a drawn one is led by its sentence. */
export const STRIP_LABEL = 24;
export const STRIP_PLOT = 42;
export const STRIP_AXIS = 18;
export const STRIP_GAP = 10;

/** Room above an unlabelled strip, whose name is a sentence above the SVG. */
export const STRIP_TOP_UNLABELLED = 6;

/** One strip with no label row. */
export function unlabelledStripHeight(): number {
  return STRIP_TOP_UNLABELLED + STRIP_PLOT + STRIP_AXIS + 2;
}

/** Height of `n` strips, labels and month rows included. */
export function stripsHeight(n: number): number {
  if (n <= 0) return 0;
  return n * (STRIP_LABEL + STRIP_PLOT + STRIP_AXIS) + (n - 1) * STRIP_GAP + 2;
}

/** Tracks an element's width, for drawing an SVG in real pixels rather than a
 *  stretched viewBox — stretched text and dots read as a bug on a phone.
 *
 *  A callback ref, not an object ref with a mount-only effect: a chart often
 *  first renders its empty line, with nothing to measure, and only draws once
 *  a range change brings data. A mount-only effect saw no element then and
 *  never looked again, so the chart kept the 320px fallback for good.
 *
 *  A new text size draws the charts again through this too: the cards' padding
 *  is in rem, so larger text always leaves a narrower chart (scripts/smoke-pwa.mjs
 *  changes it with Trends open). */
export function useWidth<T extends Element>(): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(FALLBACK_W);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    // Drawn before this frame is painted. Left to React's own timing, a turned
    // phone shows one frame of charts at the old width, which also makes the
    // page itself too wide, and then it all jumps.
    observer.current = new ResizeObserver(() => flushSync(measure));
    observer.current.observe(el);
  }, []);
  return [ref, width];
}

/** Month labels between two instants, skipping any that would crowd the one
 *  before. `toX` maps an instant to a pixel.
 *
 *  When the span crosses a calendar year, a January tick names its year
 *  instead ("2026"), so "Jan" never repeats without saying which one, and a
 *  crowded January is kept over the month before it. Shared
 *  by every chart with a time axis. */
export function monthTicks(
  x0: number,
  x1: number,
  toX: (t: number) => number,
): { x: number; label: string }[] {
  const ticks: { x: number; label: string }[] = [];
  // A date that isn't a real day compares false forever, and never ends the loop.
  if (!Number.isFinite(x0) || !Number.isFinite(x1)) return ticks;
  const start = new Date(x0);
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  let lastX = -Infinity;
  const multiYear = y !== new Date(x1).getUTCFullYear();
  for (;;) {
    const t = Date.UTC(y, m, 1);
    if (t > x1) break;
    if (t >= x0) {
      const x = toX(t);
      const yearTick = multiYear && m === 0;
      // A crowded January bumps the month before it rather than being
      // skipped: otherwise, when ticks thin out to every few months, the
      // Januaries can all fall between survivors and the axis never names
      // a year ("Mar Jul Nov Mar"). Never bumps another year tick.
      while (
        yearTick &&
        ticks.length > 0 &&
        x - lastX < 34 &&
        !/^\d+$/.test(ticks[ticks.length - 1].label)
      ) {
        ticks.pop();
        lastX = ticks.length > 0 ? ticks[ticks.length - 1].x : -Infinity;
      }
      if (x - lastX >= 34) {
        ticks.push({ x, label: yearTick ? String(y) : MONTHS[m] });
        lastX = x;
      }
    }
    m += 1;
    if (m === 12) {
      m = 0;
      y += 1;
    }
  }
  return ticks;
}

/** Index of the item whose x is nearest `px`. */
export function nearestIndex(xs: readonly number[], px: number): number {
  let best = 0;
  let bestD = Infinity;
  xs.forEach((x, i) => {
    const d = Math.abs(x - px);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** Nearest item to a pointer, given each item's x in the chart's own pixels
 *  and the chart's drawn width (the element may be scaled). */
export function pickNearest(
  xs: readonly number[],
  drawnWidth: number,
  clientX: number,
  el: Element,
): number | null {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || xs.length === 0) return null;
  return nearestIndex(xs, ((clientX - rect.left) * drawnWidth) / rect.width);
}

/**
 * `pickNearest`, for a chart where shots on one day sit at different heights:
 * the nearest day by x, then among that day's shots the nearest by y. By x
 * alone the day's first shot always won, so a tap on its second dot picked the
 * wrong shot.
 */
export function pickNearestDot(
  xs: readonly number[],
  ys: readonly number[],
  drawnWidth: number,
  drawnHeight: number,
  clientX: number,
  clientY: number,
  el: Element,
): number | null {
  const nearest = pickNearest(xs, drawnWidth, clientX, el);
  const rect = el.getBoundingClientRect();
  if (nearest === null || rect.height <= 0) return nearest;
  const py = ((clientY - rect.top) * drawnHeight) / rect.height;
  const sameDay = xs.flatMap((x, i) => (x === xs[nearest] ? [i] : []));
  return sameDay[nearestIndex(sameDay.map((i) => ys[i]), py)];
}

/** A chart's picked shot, and how to change it, when the card holds it. */
export type HeldPick = [string | null, (id: string | null) => void];

/**
 * For a card with several charts, which of them was tapped and the shot picked
 * in it. One pick for the whole card, so one callout is open at a time, and the
 * other charts can mark the same shot.
 *
 * `drawn` names the charts on the card now. A pick in one that a new range has
 * taken away reads as no pick, like a shot the range no longer shows.
 */
export function useCardPick(drawn: readonly string[]) {
  const [pick, setPick] = useState<{ chart: string; id: string } | null>(null);
  const shown = pick && drawn.includes(pick.chart) ? pick : null;
  return {
    id: shown?.id ?? null,
    clear: () => setPick(null),
    /** One chart's share of it, for `useScrub`. */
    of: (chart: string): HeldPick => [
      shown?.chart === chart ? shown.id : null,
      (id) => setPick(id === null ? null : { chart, id }),
    ],
  };
}

/**
 * One value — which shot — moved along an axis: a slider. Gives arrow keys,
 * Home and End a meaning assistive tech already announces, and lets a finger
 * or mouse drag through the shots. Swipe-back ignores anything with
 * role="slider", so a rightward scrub never leaves the screen.
 *
 * `ids` are the items in order. `props(pick)` is called during render, once
 * the chart knows where each item sits; `pick` turns a pointer position on
 * the element into an index.
 *
 * A selection the range no longer shows is simply not found in `ids`, so it
 * reads as no selection without any state to clear.
 *
 * `held` is the pick when the card keeps it for several charts (`useCardPick`),
 * and `markedId` the shot picked in any of them. The arrow keys start there, as a
 * finger would: from the end, it could take a hundred presses to look one shot
 * up in the next chart.
 */
export function useScrub(
  ids: readonly string[],
  held?: HeldPick,
  markedId: string | null = null,
) {
  const own = useState<string | null>(null);
  const [selectedId, setSelectedId] = held ?? own;
  const dragging = useRef(false);
  const index = selectedId === null ? -1 : ids.indexOf(selectedId);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = ids.length - 1;
    if (last < 0) return;
    const marked = markedId === null ? -1 : ids.indexOf(markedId);
    const start = marked < 0 ? last : marked;
    let next: number;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = index < 0 ? start : Math.max(0, index - 1);
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = index < 0 ? start : Math.min(last, index + 1);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    setSelectedId(ids[next]);
  };

  const props = (
    pick: (clientX: number, el: Element, clientY: number) => number | null,
  ) => {
    const choose = (clientX: number, el: Element, clientY: number) => {
      const i = pick(clientX, el, clientY);
      if (i !== null && ids[i] !== undefined) setSelectedId(ids[i]);
    };
    return {
      tabIndex: 0,
      role: "slider" as const,
      onKeyDown,
      onPointerDown: (e: React.PointerEvent<Element>) => {
        dragging.current = true;
        // Capture keeps the scrub alive when the finger strays off the chart.
        // Optional: jsdom has none, and a browser that refuses still scrubs
        // while the pointer stays on the chart.
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          /* capture refused; scrubbing still works on the chart itself */
        }
        choose(e.clientX, e.currentTarget, e.clientY);
      },
      onPointerMove: (e: React.PointerEvent<Element>) => {
        if (dragging.current) choose(e.clientX, e.currentTarget, e.clientY);
      },
      onPointerUp: () => {
        dragging.current = false;
      },
      onPointerCancel: () => {
        dragging.current = false;
      },
    };
  };

  return { index, props, select: setSelectedId, clear: () => setSelectedId(null) };
}
