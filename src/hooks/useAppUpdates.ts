// src/hooks/useAppUpdates.ts
//
// Registers the service worker (which saves the app's own files so it opens
// offline) and keeps the open app up to date. Mounted once, by App, because
// only App knows whether a reload would lose anything.
import { useEffect, useLayoutEffect, useRef } from "react";
import { watchForUpdates } from "../utils/appUpdate";

export function useAppUpdates(isSafe: () => boolean): void {
  const latest = useRef(isSafe);
  useLayoutEffect(() => {
    latest.current = isSafe;
  });

  useEffect(() => {
    // Only a real build has a service worker; in development it would serve
    // saved files over the ones being edited. Absent over plain HTTP too.
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    let stopped = false;
    let stop = () => {};
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
      })
      .then((registration) => {
        if (stopped) return;
        stop = watchForUpdates({
          container: navigator.serviceWorker,
          registration,
          isSafe: () => latest.current(),
          reload: () => window.location.reload(),
        });
      })
      .catch(() => {
        // Refused (some private windows do). The app works as a plain website.
      });
    return () => {
      stopped = true;
      stop();
    };
  }, []);
}
