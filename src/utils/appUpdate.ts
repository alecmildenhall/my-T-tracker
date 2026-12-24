// src/utils/appUpdate.ts
//
// Moves an open app onto a new version, quietly.
//
// The service worker downloads a new version in the background, but an app
// that is already open keeps running the old one until it is really closed,
// and a phone pauses apps rather than closing them. So when someone comes back
// after a while and nothing would be lost, the app reloads itself into the new
// version (Alec, 2026-12-21: this instead of a "New version ready" banner).
//
// Opening or reloading the page doesn't move it either: the browser serves the
// old version until every tab with the app is closed. So a page that was only
// just opened, and hasn't been touched, moves straight away. So does an old tab
// come back to after a while, if that is when it finds the new version.

/** How long the app must have been away before it may reload. Coming back from
 *  the file picker or the share sheet looks exactly like coming back to the
 *  app, and a reload there would drop the backup file just picked. */
export const AWAY_MS = 5 * 60 * 1000;

/** How long after opening, or coming back, an untouched page may still reload
 *  itself. Long enough to download the app on a phone. If it takes longer, the
 *  new version is ready and waiting the next time the page is opened. */
export const JUST_OPENED_MS = 10 * 1000;

/** What counts as using the page. `click` is for screen readers and voice
 *  control, which press a button with nothing else. */
const TOUCHES = [
  "pointerdown",
  "touchstart",
  "keydown",
  "wheel",
  "click",
] as const;

/** Whether the page was opened, or come back to, moments ago and nobody has
 *  done anything since. */
function justOpenedWatch() {
  let untouched = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = () => {
    untouched = false;
    clearTimeout(timer);
    TOUCHES.forEach((t) => window.removeEventListener(t, end, true));
  };
  const begin = () => {
    end();
    untouched = true;
    timer = setTimeout(end, JUST_OPENED_MS);
    TOUCHES.forEach((t) =>
      window.addEventListener(t, end, { capture: true, passive: true }),
    );
  };
  begin();
  return { begin, end, now: () => untouched };
}

/** A page just opened moves at most once in this long. While a publish spreads,
 *  one server can offer the new version and the next the old one, and without
 *  this the page could reload back and forth between them. */
const MOVE_AGAIN_MS = 60 * 1000;
const MOVED_AT_KEY = "hrt-shot-tracker:moved-at";

/** Records the move, in this tab only, or says no. Not being able to record it
 *  is a no as well: nothing would then stop a second one. */
function mayMove(): boolean {
  try {
    const since = Date.now() - Number(sessionStorage.getItem(MOVED_AT_KEY));
    if (since >= 0 && since < MOVE_AGAIN_MS) return false;
    sessionStorage.setItem(MOVED_AT_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

interface UpdateWatch {
  container: ServiceWorkerContainer;
  registration: ServiceWorkerRegistration;
  /** False while a reload would throw something away. Asked at the moment it
   *  matters, never remembered. */
  isSafe: () => boolean;
  reload: () => void;
  /** Watching since the page opened, which can be well before the registration
   *  is ready. Left out, the page counts as opened now. */
  justOpened?: ReturnType<typeof justOpenedWatch>;
  /** Another tab moved onto a newer version before this one was watching. */
  outdated?: boolean;
}

/** Returns the function that stops watching. */
export function watchForUpdates({
  container,
  registration,
  isSafe,
  reload,
  justOpened = justOpenedWatch(),
  outdated = false, // a newer version is in charge than this page's own
}: UpdateWatch): () => void {
  let hiddenAt: number | null = null;
  // Whether the app was already installed. If not, the first version to take
  // over is the install, not an update. Not `controller` alone: a hard reload
  // leaves the page without one although the app is installed.
  let installed = container.controller !== null || registration.active !== null;
  // This page asked for the handover, so it reloads as soon as it happens. A
  // handover another tab asked for waits for this one's next return, unless
  // this one was only just opened too.
  let asked = false;

  // The handover was asked for by a page just opened, so a tap before it
  // happens calls the reload off.
  let onlyIfUntouched = false;

  const askForHandover = () => {
    asked = true;
    registration.waiting?.postMessage({ type: "SKIP_WAITING" });
  };

  const moveIfJustOpened = () => {
    if (!justOpened.now() || !installed || !registration.waiting) return;
    if (!isSafe() || !mayMove()) return;
    onlyIfUntouched = true;
    askForHandover();
  };

  const followDownload = () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") moveIfJustOpened();
    });
  };

  const reloadIfSafe = () => {
    if (!isSafe()) return;
    outdated = false;
    reload();
  };

  // Another tab made the move, and this one was only just opened.
  const catchUp = () => {
    if (justOpened.now() && isSafe() && mayMove()) reloadIfSafe();
  };

  const onHandover = () => {
    if (!installed) {
      installed = true;
      return;
    }
    outdated = true;
    if (!asked) {
      catchUp();
      return;
    }
    asked = false;
    const touched = onlyIfUntouched && !justOpened.now();
    onlyIfUntouched = false;
    if (touched) return;
    // Asked again: the handover takes a moment, long enough to have tapped
    // "Log a shot".
    reloadIfSafe();
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      justOpened.end();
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
        onlyIfUntouched = false;
        askForHandover();
        return;
      }
      // Nothing yet, because a paused tab doesn't look. If the look below finds
      // one, move onto it now: people rarely close a tab, or come back twice.
      justOpened.begin();
    }
    // A browser looks for a new version when a page loads, and a paused app
    // never loads again. Fails offline, which is fine: there is a next time.
    registration.update().catch(() => {});
  };

  container.addEventListener("controllerchange", onHandover);
  document.addEventListener("visibilitychange", onVisibility);
  registration.addEventListener("updatefound", followDownload);
  if (outdated) catchUp();
  followDownload(); // one already under way
  moveIfJustOpened(); // or already here
  return () => {
    justOpened.end();
    registration.removeEventListener("updatefound", followDownload);
    container.removeEventListener("controllerchange", onHandover);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

interface KeepUpToDate extends Omit<
  UpdateWatch,
  "registration" | "justOpened" | "outdated"
> {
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
  const { container } = watch;
  const openedWith = container.controller;
  const justOpened = justOpenedWatch();

  const start = async () => {
    registering = true;
    try {
      registration = await register();
      if (stopped) return;
      stopWatching();
      stopWatching = watchForUpdates({
        ...watch,
        registration,
        justOpened,
        outdated: !!openedWith && container.controller !== openedWith,
      });
    } catch {
      // Refused (some private windows do) or offline. The app works as a plain
      // website until the next try.
    } finally {
      registering = false;
    }
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") justOpened.end();
    if (document.visibilityState !== "visible" || registering) return;
    const alive =
      registration?.active || registration?.waiting || registration?.installing;
    if (!alive) void start();
  };

  document.addEventListener("visibilitychange", onVisibility);
  void start();
  return () => {
    stopped = true;
    justOpened.end();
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
