// src/hooks/useAppUpdates.ts
//
// Registers the service worker (which saves the app's own files so it opens
// offline) and keeps the open app up to date. Mounted once, by App, because
// only App knows whether a reload would lose anything.
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { keepUpToDate } from "../utils/appUpdate";

interface AppUpdates {
  /** False while a reload would throw something away. */
  isSafe: () => boolean;
  /** Whether nothing on the current screen has been used yet. */
  isUnused: () => boolean;
  /** Called on coming back after a long absence. */
  cameBack: () => void;
  /** Called just before a reload that should come back to the same screen. */
  keepScreen: () => void;
}

/** Returns what to call once another tab is showing. */
export function useAppUpdates(app: AppUpdates): () => void {
  const latest = useRef(app);
  useLayoutEffect(() => {
    latest.current = app;
  });
  const updates = useRef<ReturnType<typeof keepUpToDate> | null>(null);

  useEffect(() => {
    // Only a real build has a service worker; in development it would serve
    // saved files over the ones being edited. Absent over plain HTTP too.
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const { serviceWorker } = navigator;
    const watching = keepUpToDate({
      container: serviceWorker,
      register: () =>
        serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
          scope: import.meta.env.BASE_URL,
        }),
      isSafe: () => latest.current.isSafe(),
      isUnused: () => latest.current.isUnused(),
      cameBack: () => latest.current.cameBack(),
      reload: ({ keepScreen }) => {
        if (keepScreen) latest.current.keepScreen();
        window.location.reload();
      },
    });
    updates.current = watching;
    return () => {
      updates.current = null;
      watching.stop();
    };
  }, []);

  return useCallback(() => updates.current?.screenChanged(), []);
}
