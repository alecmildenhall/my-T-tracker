// src/utils/appUpdate.ts
//
// Notices a new version, and moves the app onto it when asked.
//
// The service worker downloads a new version in the background, but the
// browser goes on serving the old one, through any number of reloads, until
// every tab with the app is really closed. A phone pauses apps rather than
// closing them, so that can be days. So the app says an update is ready and
// lets people choose when. It never reloads itself: it used to, and that could
// take the screen away from someone using it, while the rules that kept it
// from doing so left people on the old version (Alec, 2026-12-24).

interface UpdateWatch {
  container: ServiceWorkerContainer;
  registration: ServiceWorkerRegistration;
  /** A newer version than this page's own is there to be taken. Can be called
   *  more than once. */
  onReady: () => void;
  /** Another tab moved onto a newer version before this one was watching. */
  outdated?: boolean;
}

/** Returns the function that stops watching. */
export function watchForUpdates({
  container,
  registration,
  onReady,
  outdated = false,
}: UpdateWatch): () => void {
  // Whether the app was already installed. If not, the first version to take
  // over is the install, not an update. Not `controller` alone: a hard reload
  // leaves the page without one although the app is installed.
  let installed = container.controller !== null || registration.active !== null;
  let stopped = false;

  const check = () => {
    if (!stopped && installed && registration.waiting) onReady();
  };

  const followDownload = () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") check();
    });
  };

  // Another tab moved on, so this page is now the old version.
  const onHandover = () => {
    if (installed) onReady();
    installed = true;
  };

  // A browser looks for a new version when a page loads, and a paused app never
  // loads again. Fails offline, which is fine: there is a next time.
  const onVisibility = () => {
    if (document.visibilityState === "visible")
      registration.update().catch(() => {});
  };

  container.addEventListener("controllerchange", onHandover);
  document.addEventListener("visibilitychange", onVisibility);
  registration.addEventListener("updatefound", followDownload);
  if (outdated) onReady();
  followDownload(); // one already under way
  check(); // or already here
  return () => {
    stopped = true;
    registration.removeEventListener("updatefound", followDownload);
    container.removeEventListener("controllerchange", onHandover);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

interface KeepUpToDate extends Pick<UpdateWatch, "container" | "onReady"> {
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

  const start = async () => {
    registering = true;
    try {
      registration = await register();
      if (stopped) return;
      stopWatching();
      stopWatching = watchForUpdates({
        ...watch,
        registration,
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

/** How long moving onto a new version may take before reloading anyway. */
const RELOAD_WAIT_MS = 10_000;

/** How much of that the crash screen may spend looking for something newer
 *  still, when a version is already waiting. A connection that hangs would
 *  otherwise use up all of it, and the reload would open the crashing version
 *  again. */
const LOOK_WAIT_MS = 5_000;

/** Always reloads in the end: offline, or with nothing newer, the saved
 *  version is all there is. */
async function reloadAfter(
  work: Promise<void> | undefined,
  reload: () => void,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, RELOAD_WAIT_MS);
  });
  try {
    if (work) await Promise.race([work, tooLong]);
  } catch {
    // Offline, most likely.
  }
  clearTimeout(timer);
  reload();
}

/** Reloads into the version that is ready, for Update now. */
export const updateNow = (
  container: ServiceWorkerContainer,
  reload: () => void,
): Promise<void> =>
  reloadAfter(
    container.getRegistration().then((r) => r && handOver(container, r)),
    reload,
  );

/** Reloads into the newest version there is, for the crash screen. A plain
 *  reload opens the saved files again, so a version that crashes would go on
 *  crashing after its fix was published. */
export const reloadIntoNewest = (
  container: ServiceWorkerContainer | undefined,
  reload: () => void,
): Promise<void> => reloadAfter(container && takeNewest(container), reload);

/** Puts the waiting version, if there is one, in charge. */
async function handOver(
  container: ServiceWorkerContainer,
  { waiting }: ServiceWorkerRegistration,
): Promise<void> {
  if (!waiting) return;
  await new Promise<void>((resolve) => {
    container.addEventListener("controllerchange", () => resolve(), {
      once: true,
    });
    waiting.postMessage({ type: "SKIP_WAITING" });
  });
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
  await handOver(container, registration);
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
