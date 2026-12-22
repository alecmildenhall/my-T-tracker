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
  // Whether the app was already installed. If not, the first version to take
  // over is the install, not an update. Not `controller` alone: a hard reload
  // leaves the page without one although the app is installed.
  let installed = container.controller !== null || registration.active !== null;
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
    if (!installed) {
      installed = true;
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

interface KeepUpToDate extends Omit<UpdateWatch, "registration"> {
  register: () => Promise<ServiceWorkerRegistration>;
}

/** Installs the service worker and watches it for updates. If the first install
 *  fails (the connection drops, or a publish is half done) the browser throws
 *  the registration away, so this starts over the next time you come back.
 *  Returns the function that stops it all. */
export function keepUpToDate({
  register,
  ...watch
}: KeepUpToDate): () => void {
  let registration: ServiceWorkerRegistration | null = null;
  let registering = false;
  let stopped = false;
  let stopWatching = () => {};

  const start = async () => {
    registering = true;
    try {
      registration = await register();
      if (stopped) return;
      stopWatching();
      stopWatching = watchForUpdates({ ...watch, registration });
    } catch {
      // Refused (some private windows do) or offline. The app works as a plain
      // website until the next try.
    } finally {
      registering = false;
    }
  };

  const onVisibility = () => {
    if (document.visibilityState !== "visible" || registering) return;
    const alive =
      registration?.active || registration?.waiting || registration?.installing;
    if (!alive) void start();
  };

  document.addEventListener("visibilitychange", onVisibility);
  void start();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisibility);
    stopWatching();
  };
}

/** How long the crash screen's Reload may spend looking for a fix. */
const RELOAD_WAIT_MS = 10_000;

/** How much of that may go on looking for something newer still, when a
 *  version is already waiting. A connection that hangs would otherwise use up
 *  all of it, and the reload would open the crashing version again. */
const LOOK_WAIT_MS = 5_000;

/** Reloads into the newest version there is, for the crash screen. A plain
 *  reload opens the saved files again, so a version that crashes would go on
 *  crashing after its fix was published. Always reloads in the end: offline,
 *  or with nothing newer, the saved version is all there is. */
export async function reloadIntoNewest(
  container: ServiceWorkerContainer | undefined,
  reload: () => void,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, RELOAD_WAIT_MS);
  });
  try {
    if (container) await Promise.race([takeNewest(container), tooLong]);
  } catch {
    // Offline, most likely.
  }
  clearTimeout(timer);
  reload();
}

async function takeNewest(container: ServiceWorkerContainer): Promise<void> {
  const registration = await container.getRegistration();
  if (!registration) return;
  const looked = lookForNewer(registration);
  if (registration.waiting) {
    await Promise.race([
      looked,
      new Promise<void>((resolve) => setTimeout(resolve, LOOK_WAIT_MS)),
    ]);
  } else {
    await looked;
  }
  const { waiting } = registration;
  if (!waiting) return;
  await new Promise<void>((resolve) => {
    container.addEventListener("controllerchange", () => resolve(), {
      once: true,
    });
    waiting.postMessage({ type: "SKIP_WAITING" });
  });
}

/** Checks for a newer version and waits for it to download. */
async function lookForNewer(
  registration: ServiceWorkerRegistration,
): Promise<void> {
  // A version already waiting may be the fix, so a failed look is no reason
  // to skip it.
  await registration.update().catch(() => {});
  const downloading = registration.installing;
  if (!downloading) return;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (downloading.state === "installing") return;
      downloading.removeEventListener("statechange", check);
      resolve();
    };
    downloading.addEventListener("statechange", check);
    check();
  });
}
