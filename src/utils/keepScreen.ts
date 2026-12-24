// src/utils/keepScreen.ts
//
// The app always opens on Home. The one exception is when it reloads itself
// into a new version while you are using it (appUpdate.ts): then you should
// still be where you were. Only the tab, which half of Trends, the chart range
// and how far it was scrolled are kept, for this tab of the browser only, and
// only for the moment a reload takes. Never what was searched or filtered for.
import type { HistorySegment } from "../components/HistorySegments";
import type { View } from "../types/view";
import type { TrendsRange } from "./trends";

const KEY = "hrt-shot-tracker:screen";
/** Longer than a reload takes. Past it, this is a fresh opening. */
const KEEP_MS = 30_000;
const VIEWS: readonly View[] = ["home", "history", "settings"];
const SEGMENTS: readonly HistorySegment[] = ["trends", "list"];
const RANGES: readonly TrendsRange[] = ["3m", "6m", "1y", "all"];

interface Screen {
  view: View;
  segment: HistorySegment;
  range: TrendsRange;
  top: number;
  /** Whether focus was somewhere a keyboard user would miss it. */
  focusTab: boolean;
}

export function keepScreen(screen: Screen): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...screen, at: Date.now() }));
  } catch {
    // Not kept, so the reload opens on Home.
  }
}

export function keptScreen(): Screen | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    const age = Date.now() - kept?.at;
    if (!(age >= 0 && age < KEEP_MS)) return null;
    if (
      !VIEWS.includes(kept.view) ||
      !SEGMENTS.includes(kept.segment) ||
      !RANGES.includes(kept.range)
    )
      return null;
    return {
      view: kept.view,
      segment: kept.segment,
      range: kept.range,
      top: typeof kept.top === "number" ? kept.top : 0,
      focusTab: kept.focusTab === true,
    };
  } catch {
    return null;
  }
}

export function forgetScreen(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // It goes out of date by itself.
  }
}
