// src/utils/appUpdate.ts
//
// Moves an open app onto a new version, quietly.
//
// The service worker downloads a new version in the background, but an app
// that is already open keeps running the old one until it is really closed,
// and a phone pauses apps rather than closing them. So when someone comes back
// after a while and nothing would be lost, the app reloads itself into the new
// version (Alec, 2026-12-21: this instead of a "New version ready" banner).

/** How long the app must have been away before it may reload. Coming back from
 *  the file picker or the share sheet looks exactly like coming back to the
 *  app, and a reload there would drop the backup file just picked. */
export const AWAY_MS = 5 * 60 * 1000;

interface UpdateWatch {
  container: ServiceWorkerContainer;
  registration: ServiceWorkerRegistration;
  /** False while a reload would throw something away. Asked at the moment it
   *  matters, never remembered. */
  isSafe: () => boolean;
  reload: () => void;
}

/** Returns the function that stops watching. */
export function watchForUpdates({
  container,
  registration,
  isSafe,
  reload,
}: UpdateWatch): () => void {
  let hiddenAt: number | null = null;
  // Whether a version has ever been in charge of this page. The first one to
  // take over a page that had none is the install, not an update.
  let hasController = container.controller !== null;
  // A newer version is in charge than the one this page was loaded from.
  let outdated = false;
  // This page asked for the handover, so it reloads as soon as it happens. A
  // handover another tab asked for waits for this one's next return.
  let asked = false;

  const reloadIfSafe = () => {
    if (!isSafe()) return;
    outdated = false;
    reload();
  };

  const onHandover = () => {
    if (!hasController) {
      hasController = true;
      return;
    }
    outdated = true;
    if (!asked) return;
    asked = false;
    // Asked again: the handover takes a moment, long enough to have tapped
    // "Log a shot".
    reloadIfSafe();
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    hiddenAt = null;
    if (away >= AWAY_MS && isSafe()) {
      if (outdated) {
        reloadIfSafe();
        return;
      }
      if (registration.waiting) {
        asked = true;
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
        return;
      }
    }
    // A browser looks for a new version when a page loads, and a paused app
    // never loads again. Fails offline, which is fine: there is a next time.
    registration.update().catch(() => {});
  };

  container.addEventListener("controllerchange", onHandover);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    container.removeEventListener("controllerchange", onHandover);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
