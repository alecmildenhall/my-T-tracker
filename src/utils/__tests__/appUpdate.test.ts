import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAY_MS, keepUpToDate, reloadIntoNewest, watchForUpdates } from "../appUpdate";

// The browser's side of an update, driven by hand: `waiting` is a new version
// that has finished downloading, and taking it over fires `controllerchange`.
function fakeBrowser({
  controlled = true,
  installed = controlled,
}: { controlled?: boolean; installed?: boolean } = {}) {
  const container = new EventTarget() as EventTarget & {
    controller: object | null;
  };
  container.controller = controlled ? {} : null;
  const takeOver = () => {
    container.controller = {};
    registration.waiting = null;
    container.dispatchEvent(new Event("controllerchange"));
  };
  const registration = {
    active: installed ? {} : null,
    waiting: null as { postMessage: ReturnType<typeof vi.fn> } | null,
    update: vi.fn(async () => {}),
  };
  const download = (onAsk: () => void = takeOver) => {
    registration.waiting = { postMessage: vi.fn(onAsk) };
    return registration.waiting;
  };
  return { container, registration, takeOver, download };
}

let visibility: DocumentVisibilityState = "visible";
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
};
const leaveFor = (ms: number) => {
  setVisibility("hidden");
  vi.setSystemTime(Date.now() + ms);
  setVisibility("visible");
};

let stop = () => {};
const start = (
  b: ReturnType<typeof fakeBrowser>,
  isSafe: () => boolean = () => true,
) => {
  const reload = vi.fn();
  stop = watchForUpdates({
    container: b.container as unknown as ServiceWorkerContainer,
    registration: b.registration as unknown as ServiceWorkerRegistration,
    isSafe,
    reload,
  });
  return reload;
};

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("quiet updates", () => {
  it("reloads into a waiting version when you come back after a while", () => {
    const b = fakeBrowser();
    const reload = start(b);
    const waiting = b.download();
    leaveFor(AWAY_MS);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload while you are using the app", () => {
    const b = fakeBrowser();
    const reload = start(b);
    const waiting = b.download();
    vi.advanceTimersByTime(AWAY_MS * 10);
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload after a short trip, like the file picker", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.download();
    leaveFor(AWAY_MS - 1);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does nothing when there is no new version", () => {
    const b = fakeBrowser();
    const reload = start(b);
    leaveFor(AWAY_MS);
    expect(reload).not.toHaveBeenCalled();
  });

  it("looks for a new version each time you come back", () => {
    // A phone pauses the app rather than closing it, so without this it would
    // never check again after the first launch.
    const b = fakeBrowser();
    start(b);
    leaveFor(1000);
    leaveFor(1000);
    expect(b.registration.update).toHaveBeenCalledTimes(2);
  });

  it("survives a check that fails, as it does offline", async () => {
    const b = fakeBrowser();
    b.registration.update.mockRejectedValue(new Error("offline"));
    start(b);
    leaveFor(1000);
    await vi.advanceTimersByTimeAsync(0);
  });

  it("waits while something would be lost, then updates next time", () => {
    const b = fakeBrowser();
    let safe = false;
    const reload = start(b, () => safe);
    const waiting = b.download();
    leaveFor(AWAY_MS);
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    safe = true;
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("checks again at the moment of reloading", () => {
    // Handing over takes a moment, long enough to tap Log a shot.
    const b = fakeBrowser();
    let safe = true;
    const reload = start(b, () => safe);
    b.download(() => {});
    leaveFor(AWAY_MS);
    safe = false;
    b.takeOver();
    expect(reload).not.toHaveBeenCalled();
    safe = true;
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload when another tab updates, until you next come back", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.takeOver();
    expect(reload).not.toHaveBeenCalled();
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not count the first ever install as an update", () => {
    const b = fakeBrowser({ controlled: false });
    const reload = start(b);
    b.takeOver();
    leaveFor(AWAY_MS);
    expect(reload).not.toHaveBeenCalled();
    // The next one is.
    b.takeOver();
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("updates a page opened with a hard reload", () => {
    // A hard reload skips the service worker, so nothing is in charge of the
    // page although the app is installed. The next takeover is an update.
    const b = fakeBrowser({ controlled: false, installed: true });
    const reload = start(b);
    b.takeOver();
    expect(reload).not.toHaveBeenCalled();
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads once per version", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.download();
    leaveFor(AWAY_MS);
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

// The crash screen's Reload. A plain reload serves the saved files again, so a
// version that crashes would keep crashing after its fix was published.
describe("reloading into the newest version", () => {
  function crashed() {
    const container = new EventTarget();
    const reload = vi.fn();
    const takeOver = () =>
      container.dispatchEvent(new Event("controllerchange"));
    const worker = (state: string) =>
      Object.assign(new EventTarget(), { state, postMessage: vi.fn() });
    const registration = {
      installing: null as ReturnType<typeof worker> | null,
      waiting: null as ReturnType<typeof worker> | null,
      update: vi.fn(async () => {}),
    };
    const getRegistration = vi.fn(
      async (): Promise<typeof registration | undefined> => registration,
    );
    Object.assign(container, { getRegistration });
    const press = () =>
      reloadIntoNewest(container as unknown as ServiceWorkerContainer, reload);
    return { container, registration, getRegistration, worker, takeOver, reload, press };
  }

  it("hands over to a version already waiting, then reloads once", async () => {
    const c = crashed();
    const waiting = (c.registration.waiting = c.worker("installed"));
    void c.press();
    await vi.advanceTimersByTimeAsync(0);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    // Reloading before the handover would open the broken version again.
    expect(c.reload).not.toHaveBeenCalled();
    c.takeOver();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.reload).toHaveBeenCalledTimes(1);
  });

  it("looks for a fix, and waits for it to download", async () => {
    const c = crashed();
    const next = c.worker("installing");
    c.registration.update.mockImplementation(async () => {
      c.registration.installing = next;
    });
    void c.press();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.reload).not.toHaveBeenCalled();
    next.state = "installed";
    c.registration.installing = null;
    c.registration.waiting = next;
    next.dispatchEvent(new Event("statechange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    c.takeOver();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.reload).toHaveBeenCalledTimes(1);
  });

  it("reloads straight away when there is nothing newer", async () => {
    const c = crashed();
    void c.press();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.reload).toHaveBeenCalledTimes(1);
  });

  it("still reloads offline, where looking fails", async () => {
    const c = crashed();
    c.registration.update.mockRejectedValue(new Error("offline"));
    void c.press();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.reload).toHaveBeenCalledTimes(1);
  });

  it("still reloads with no service worker, or none registered", async () => {
    const reload = vi.fn();
    await reloadIntoNewest(undefined, reload);
    expect(reload).toHaveBeenCalledTimes(1);
    const c = crashed();
    c.getRegistration.mockResolvedValue(undefined);
    await c.press();
    expect(c.reload).toHaveBeenCalledTimes(1);
  });

  it.each(["the look", "a newer download"])(
    "still takes the version already waiting when %s hangs",
    async (what) => {
      const c = crashed();
      const waiting = (c.registration.waiting = c.worker("installed"));
      c.registration.update.mockImplementation(() => {
        if (what === "the look") return new Promise(() => {});
        c.registration.installing = c.worker("installing");
        return Promise.resolve();
      });
      waiting.postMessage.mockImplementation(c.takeOver);
      void c.press();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
      expect(c.reload).toHaveBeenCalledTimes(1);
    },
  );

  it("never leaves the button dead when the handover stalls", async () => {
    const c = crashed();
    c.registration.waiting = c.worker("installed");
    void c.press();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.reload).toHaveBeenCalledTimes(1);
  });
});

describe("a first install that fails", () => {
  // The browser throws the registration away, so nothing is left to look for
  // updates and a paused app would never try again.
  const refused = () => {
    const b = fakeBrowser({ controlled: false });
    return Object.assign(b.registration, { installing: null as object | null });
  };
  const watch = (register: () => Promise<unknown>, container = new EventTarget()) => {
    const reload = vi.fn();
    stop = keepUpToDate({
      container: container as unknown as ServiceWorkerContainer,
      register: register as () => Promise<ServiceWorkerRegistration>,
      isSafe: () => true,
      reload,
    });
    return reload;
  };
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("tries again when you come back", async () => {
    const register = vi.fn(async () => refused());
    watch(register);
    await settle();
    expect(register).toHaveBeenCalledTimes(1);
    leaveFor(1000);
    await settle();
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("tries again after the browser could not register at all", async () => {
    const register = vi.fn(async () => {
      throw new Error("offline");
    });
    watch(register);
    await settle();
    leaveFor(1000);
    await settle();
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("then updates as usual, without taking the install for an update", async () => {
    const b = fakeBrowser({ controlled: false });
    const register = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(refused())
      .mockResolvedValue(b.registration);
    const reload = watch(register, b.container);
    await settle();
    leaveFor(1000);
    await settle();
    b.registration.active = {};
    b.takeOver();
    leaveFor(AWAY_MS);
    await settle();
    expect(reload).not.toHaveBeenCalled();
    b.download();
    leaveFor(AWAY_MS);
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it.each(["active", "waiting", "installing"])(
    "leaves a registration with something %s alone",
    async (state) => {
      const register = vi.fn(async () =>
        Object.assign(refused(), { [state]: { postMessage: vi.fn() } }),
      );
      watch(register);
      await settle();
      leaveFor(1000);
      await settle();
      expect(register).toHaveBeenCalledTimes(1);
    },
  );

  it("does not start a second try while the first is still going", async () => {
    const register = vi.fn(() => new Promise(() => {}));
    watch(register);
    leaveFor(1000);
    await settle();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("stops for good, even while still registering", async () => {
    let done: (registration: unknown) => void = () => {};
    const b = fakeBrowser();
    const register = vi.fn(() => new Promise((r) => (done = r)));
    const reload = watch(register, b.container);
    stop();
    done(b.registration);
    await settle();
    b.download();
    leaveFor(AWAY_MS);
    await settle();
    expect(register).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });
});
