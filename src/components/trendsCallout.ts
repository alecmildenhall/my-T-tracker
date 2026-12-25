// src/components/trendsCallout.ts
//
// The non-component half of the pinned callout (TrendsPin.tsx): the bar-chart
// hint, the lane width hook, dismissal, and where a bar callout rests.
import type React from "react";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useWidth } from "./trendsChart";
import { handOffFocus } from "../utils/focus";
import type { GroupText } from "../utils/trendsGroup";

export const BAR_HINT = "Tap a bar to see the number of shots.";

/** A callout's lane: its width, for placing the callout in real pixels, the
 *  callback to attach it with, and the element. The callback never changes: a
 *  new one each render leaves the element null while React swaps them, which is
 *  just when the callout is being placed. */
export function useLane(): [
  number,
  (el: HTMLDivElement | null) => void,
  React.RefObject<HTMLDivElement | null>,
] {
  const [widthRef, w] = useWidth<HTMLDivElement>();
  const lane = useRef<HTMLDivElement | null>(null);
  const attach = useCallback(
    (el: HTMLDivElement | null) => {
      lane.current = el;
      widthRef(el);
    },
    [widthRef],
  );
  return [w, attach, lane];
}

/** A callout for several shots on one spot: a title, then a button for each. */
export interface PinGroup {
  title: string;
  rows: { id: string; label: string; onOpen: (el: HTMLButtonElement) => void }[];
}

/**
 * For each shot, the callout it shares with the others drawn on exactly its
 * spot, or undefined when it has the spot to itself. Without it, only one of
 * the shots could be read or opened: they are one dot to look at and to tap.
 */
export function groupsBySpot(
  ids: readonly string[],
  xs: readonly number[],
  ys: readonly number[],
  describe: (indices: number[]) => GroupText,
  open: (id: string, el: HTMLButtonElement) => void,
): (PinGroup | undefined)[] {
  const spots = new Map<string, number[]>();
  const spot = (i: number) => `${xs[i]},${ys[i]}`;
  ids.forEach((_, i) => {
    const at = spots.get(spot(i));
    if (at) at.push(i);
    else spots.set(spot(i), [i]);
  });
  const groups = new Map<string, PinGroup>();
  for (const [key, at] of spots) {
    if (at.length < 2) continue;
    const { title, labels } = describe(at);
    groups.set(key, {
      title,
      rows: at.map((i, k) => ({
        id: ids[i],
        label: labels[k],
        onOpen: (el) => open(ids[i], el),
      })),
    });
  }
  return ids.map((_, i) => groups.get(spot(i)));
}

/** A press on any of these keeps a callout open. */
const KEEP = '[role="slider"], .sitebars, .pin';

/**
 * Closes a pick on a press anywhere except a chart or the callout, inside the
 * card or out, or on Escape while focus is in the card. Re-tapping a mark, a
 * tap between bars and a tap on a bar's label all keep it (Alec, 2026-12-19).
 *
 * A press inside a dialog is not a tap off the chart: the shot's sheet sits
 * over it, and its callout is where focus goes back when the sheet closes.
 * Escape on the callout itself removes the element holding focus, so focus
 * moves to the chart first.
 */
export function useDismiss(
  cardRef: React.RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  const fn = useRef(close);
  useLayoutEffect(() => {
    fn.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const card = cardRef.current;
      if (!card) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[role="dialog"]')) return;
      const hit = target?.closest(KEEP);
      if (!hit || !card.contains(hit)) fn.current();
    };
    const key = (e: KeyboardEvent) => {
      const card = cardRef.current;
      if (e.key !== "Escape" || !card?.contains(document.activeElement)) return;
      if (document.activeElement?.closest(".pin")) {
        handOffFocus(card.querySelector<HTMLElement>('[role="slider"]'), card);
      }
      fn.current();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [cardRef, open]);
}

/** Where a bar callout sits in its lane: its top, and the lane height its
 *  leader runs down to. */
export type Rest = (left: number, w: number, h: number) => { top: number; height: number };

/** The top of a column's coloured part, not of its whole tap area. */
export function barTop(el: Element): number {
  const r = el.getBoundingClientRect();
  const h = (el as HTMLElement).style.getPropertyValue("--h").trim();
  const pct = h.endsWith("%") ? parseFloat(h) / 100 : 0;
  return r.bottom - Math.max(2, r.height * pct);
}

/** Whether a placed callout really lands on this element. */
export function overlaps(box: DOMRect | null, el: Element | null | undefined): boolean {
  const r = el?.getBoundingClientRect();
  return (
    !!box &&
    !!r &&
    box.left < r.right &&
    box.right > r.left &&
    box.top < r.bottom &&
    box.bottom > r.top
  );
}

/**
 * On the shot site chart the callout rests just above the line of boxes holding
 * the tapped site, so it never covers that place's name, and its leader reaches
 * the box. Above the first line instead, it could be off the top of the screen.
 */
export function restAboveBoxes(
  lane: HTMLElement | null,
  line: Element | null | undefined,
  box: Element | null | undefined,
  h: number,
): { top: number; height: number } {
  if (!lane || !line || !box) return { top: 0, height: h + 12 };
  const L = lane.getBoundingClientRect();
  const top = Math.max(0, line.getBoundingClientRect().top - L.top - h - 10);
  return { top, height: Math.max(h + 6, box.getBoundingClientRect().top - L.top - top) };
}

/**
 * Which line of boxes a shot site callout rests above: the tapped one, or, past
 * the card's first line, the top one of the pair it belongs to. Those two sit
 * close together, and a callout between them hid the very bars it is there to
 * compare. When there is no room for it up there on the screen, the tapped one
 * after all, since a callout nobody can see is worse.
 */
export function lineToClear(tapped: Element | null | undefined, h: number): Element | null {
  const line = tapped?.closest(".sitebars") ?? null;
  const pair = line?.closest(".siterows");
  if (!pair?.previousElementSibling?.matches(".siterows")) return line;
  const top = pair.querySelector(".sitebars");
  const header = document.querySelector(".trends__ranges")?.getBoundingClientRect().bottom ?? 0;
  return top && top.getBoundingClientRect().top - h - 10 >= header ? top : line;
}

/**
 * A bar callout rests just above the tapped bars, lifted to clear any taller
 * bar it would cover. Measured from the lane's own top, at the moment the
 * callout is placed, so it reads the real layout rather than predicting it.
 */
export function restAbove(
  lane: HTMLElement | null,
  chart: HTMLElement | null,
  picked: Element[],
  left: number,
  w: number,
  h: number,
): { top: number; height: number } {
  if (!lane || !chart) return { top: 0, height: h + 12 };
  const L = lane.getBoundingClientRect();
  const a = L.left + left - 4;
  const b = L.left + left + w + 4;
  const under = [...chart.querySelectorAll(".sitebars__bar")].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.right > a && r.left < b;
  });
  const tallest = Math.min(...under.map(barTop), Infinity);
  const target = picked.length ? Math.min(...picked.map(barTop)) : tallest;
  const top = Math.max(0, Math.min(tallest, target) - L.top - h - 8);
  return { top, height: Math.max(h + 6, target - L.top - top) };
}

