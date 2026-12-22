// src/hooks/useAppUpdates.ts
//
// Registers the service worker (which saves the app's own files so it opens
// offline) and keeps the open app up to date. Mounted once, by App, because
// only App knows whether a reload would lose anything.
import { useEffect, useLayoutEffect, useRef } from "react";
import { keepUpToDate } from "../utils/appUpdate";

export function useAppUpdates(isSafe: () => boolean): void {
  const latest = useRef(isSafe);
  useLayoutEffect(() => {
    latest.current = isSafe;
  });

  useEffect(() => {
    // Only a real build has a service worker; in development it would serve
    // saved files over the ones being edited. Absent over plain HTTP too.
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const { serviceWorker } = navigator;
    return keepUpToDate({
      container: serviceWorker,
      register: () =>
        serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
          scope: import.meta.env.BASE_URL,
        }),
      isSafe: () => latest.current(),
      reload: () => window.location.reload(),
    });
  }, []);
}
