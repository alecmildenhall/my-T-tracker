// src/utils/keepScreen.ts
//
// The app always opens on Home. The one exception is Update now, which has to
// reload the app: you should still be where you were. Only the tab, which half
// of Trends and the chart range are kept, for this tab of the browser only and
// only for as long as a reload takes. Never what was searched or filtered for.
import type { HistorySegment } from "../components/HistorySegments";
import type { View } from "../types/view";
import type { TrendsRange } from "./trends";

const KEY = "hrt-shot-tracker:screen";
/** Longer than a reload takes. Past it, this is a fresh opening. */
const KEEP_MS = 30_000;
const VIEWS: readonly View[] = ["home", "history", "settings"];
const SEGMENTS: readonly HistorySegment[] = ["trends", "list"];
const RANGES: readonly TrendsRange[] = ["3m", "6m", "1y", "all"];

export interface Screen {
  view: View;
  segment: HistorySegment;
  range: TrendsRange;
}

export function keepScreen(screen: Screen): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...screen, at: Date.now() }));
  } catch {
    // Not kept, so the reload opens on Home.
  }
}

/** The screen to open on, if an update just reloaded the app. Taken rather
 *  than read: if the new version crashes there, the next try opens on Home. */
export function takeScreen(): Screen | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    sessionStorage.removeItem(KEY);
    const age = Date.now() - kept?.at;
    if (!(age >= 0 && age < KEEP_MS)) return null;
    const { view, segment, range } = kept;
    return VIEWS.includes(view) &&
      SEGMENTS.includes(segment) &&
      RANGES.includes(range)
      ? { view, segment, range }
      : null;
  } catch {
    return null;
  }
}
