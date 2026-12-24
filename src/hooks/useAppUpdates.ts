// src/hooks/useAppUpdates.ts
//
// Registers the service worker (which saves the app's own files so it opens
// offline), says when a new version is ready, and moves onto it when asked.
// Mounted once, by App.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { keepUpToDate, updateNow } from "../utils/appUpdate";
import { historySettled } from "./useBackToClose";

/** Longer than a page takes to go. Still here after it, the browser dropped the
 *  reload, and the button has to work again. */
const RELOAD_LOST_MS = 5_000;

interface Options {
  /** Asked at the moment of reloading. The handover takes a moment, long
   *  enough to have opened something since pressing the button. */
  mayReload: () => boolean;
  beforeReload: () => void;
}

export type UseAppUpdates = (options: Options) => {
  ready: boolean;
  updating: boolean;
  update: () => void;
};

export const useAppUpdates: UseAppUpdates = (options) => {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const [ready, setReady] = useState(false);
  const [updating, setUpdating] = useState(false);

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
      onReady: () => setReady(true),
    });
  }, []);

  const update = useCallback(() => {
    setUpdating(true);
    void updateNow(navigator.serviceWorker, async () => {
      // The question about unsaved work may have only just closed.
      await historySettled();
      if (!latest.current.mayReload()) {
        setUpdating(false);
        return;
      }
      latest.current.beforeReload();
      window.location.reload();
      setTimeout(() => setUpdating(false), RELOAD_LOST_MS);
    });
  }, []);

  return { ready, updating, update };
};
