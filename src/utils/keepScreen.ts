// src/utils/keepScreen.ts
//
// The app always opens on Home. The one exception is when it reloads itself
// into a new version while you are using it (appUpdate.ts): then you should
// still be where you were. Only the tab and how far it was scrolled are kept,
// for this tab of the browser only, and only for the moment a reload takes.
import type { View } from "../types/view";

const KEY = "hrt-shot-tracker:screen";
/** Longer than a reload takes. Past it, this is a fresh opening. */
const KEEP_MS = 30_000;
const VIEWS: readonly View[] = ["home", "history", "settings"];

interface Screen {
  view: View;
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
    if (!(age >= 0 && age < KEEP_MS) || !VIEWS.includes(kept.view)) return null;
    return {
      view: kept.view,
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
