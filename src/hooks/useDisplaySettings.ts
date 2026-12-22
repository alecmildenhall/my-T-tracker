// src/hooks/useDisplaySettings.ts
//
// Owns this device's display settings (light or dark, and the app icon) and
// applies them to the page. Mounted ONCE, by App, which hands the result to
// Settings: two instances would each hold their own copy of the stored value.
import {
  useCallback,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocalStorage } from "./useLocalStorage";
import { STORAGE_KEYS } from "../storageKeys";
import {
  DARK_QUERY,
  applyAppIcon,
  applyTheme,
  iconFromAddress,
  resolveTheme,
  sanitizeDisplaySettings,
  type AppIconId,
  type Appearance,
  type DisplaySettings,
  type Theme,
} from "../utils/appearance";

export interface UseDisplaySettings {
  appearance: Appearance;
  appIcon: AppIconId;
  theme: Theme;
  setAppearance: (a: Appearance) => void;
  setAppIcon: (i: AppIconId) => void;
}

const EMPTY: DisplaySettings = {};

// matchMedia is absent in some test environments and very old browsers; with
// no answer, "Match my device" falls back to light, the platform default.
const darkQuery = (): MediaQueryList | null =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DARK_QUERY)
    : null;

function subscribeToDevice(onChange: () => void): () => void {
  const q = darkQuery();
  if (!q) return () => {};
  q.addEventListener("change", onChange);
  return () => q.removeEventListener("change", onChange);
}

export function useDisplaySettings(): UseDisplaySettings {
  const [stored, setStored] = useLocalStorage<DisplaySettings>(
    STORAGE_KEYS.display,
    EMPTY,
    { sanitize: sanitizeDisplaySettings },
  );
  const appearance = stored.appearance ?? "system";
  // Read once: it is about how the app was opened, not where the page is now.
  const [addedWith] = useState(() => iconFromAddress(window.location.hash));
  const appIcon = stored.appIcon ?? addedWith ?? "shot";

  // The device's light/dark setting, read live: it can change while the app
  // is open (an automatic sunset switch), and "Match my device" follows.
  const prefersDark = useSyncExternalStore(
    subscribeToDevice,
    () => darkQuery()?.matches ?? false,
    () => false,
  );

  const theme = resolveTheme(appearance, prefersDark);
  // Layout effects, so a change lands before the browser paints the next frame.
  useLayoutEffect(() => applyTheme(theme), [theme]);
  useLayoutEffect(() => applyAppIcon(appIcon), [appIcon]);

  const setAppearance = useCallback(
    (a: Appearance) => setStored((prev) => ({ ...prev, appearance: a })),
    [setStored],
  );
  const setAppIcon = useCallback(
    (i: AppIconId) => setStored((prev) => ({ ...prev, appIcon: i })),
    [setStored],
  );

  return { appearance, appIcon, theme, setAppearance, setAppIcon };
}
