import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepUpToDate,
  reloadIntoNewest,
  updateNow,
  watchForUpdates,
} from "../appUpdate";

// The browser's side of an update, driven by hand: `waiting` is a new version
// that has finished downloading, and taking it over fires `controllerchange`.
function fakeBrowser({
  controlled = true,
  installed = controlled,
}: { controlled?: boolean; installed?: boolean } = {}) {
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? {} : (null as object | null),
    getRegistration: async () => registration,
  });
  const registration = Object.assign(new EventTarget(), {
    active: installed ? {} : (null as object | null),
    waiting: null as { postMessage: ReturnType<typeof vi.fn> } | null,
    installing: null as (EventTarget & { state: string }) | null,
    update: vi.fn(async () => {}),
  });
  const takeOver = () => {
    container.controller = {};
    registration.active = {};
    registration.waiting = null;
    container.dispatchEvent(new Event("controllerchange"));
  };
  const download = (onAsk: () => void = takeOver) => {
    registration.waiting = { postMessage: vi.fn(onAsk) };
    return registration.waiting;
  };
  // The same, one step at a time: a new version is found, then has downloaded.
  const find = () => {
    registration.installing = Object.assign(new EventTarget(), {
      state: "installing",
    });
    registration.dispatchEvent(new Event("updatefound"));
  };
  const finish = () => {
    const worker = registration.installing!;
    registration.installing = null;
    download();
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
  };
  return { container, registration, takeOver, download, find, finish };
}

let visibility: DocumentVisibilityState = "visible";
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
};
const leaveAndReturn = () => {
  setVisibility("hidden");
  setVisibility("visible");
};
const settle = () => vi.advanceTimersByTimeAsync(0);

let stop = () => {};
const start = (b: ReturnType<typeof fakeBrowser>) => {
  const onReady = vi.fn();
  stop = watchForUpdates({
    container: b.container as unknown as ServiceWorkerContainer,
    registration: b.registration as unknown as ServiceWorkerRegistration,
    onReady,
  });
  return onReady;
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

describe("noticing a new version", () => {
  it("says so when one was already waiting", () => {
    const b = fakeBrowser();
    b.download();
    expect(start(b)).toHaveBeenCalled();
  });

  it("says so once one has downloaded, not before", () => {
    const b = fakeBrowser();
    const onReady = start(b);
    b.find();
    expect(onReady).not.toHaveBeenCalled();
    b.finish();
    expect(onReady).toHaveBeenCalled();
  });

  it("notices a download that began before it was watching", () => {
    const b = fakeBrowser();
    b.find();
    const onReady = start(b);
    b.finish();
    expect(onReady).toHaveBeenCalled();
  });

  // Nothing may move the app but the button (Alec, 2026-12-24).
  it("never takes the new version by itself", () => {
    const b = fakeBrowser();
    const waiting = b.download();
    start(b);
    setVisibility("hidden");
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    setVisibility("visible");
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(waiting.postMessage).not.toHaveBeenCalled();
  });

  it("says nothing when there is no new version", () => {
    const b = fakeBrowser();
    const onReady = start(b);
    leaveAndReturn();
    expect(onReady).not.toHaveBeenCalled();
  });

  it("looks for one each time you come back", () => {
    // A phone pauses the app rather than closing it, so without this it would
    // never check again after the first launch.
    const b = fakeBrowser();
    start(b);
    leaveAndReturn();
    leaveAndReturn();
    expect(b.registration.update).toHaveBeenCalledTimes(2);
  });

  it("survives a check that fails, as it does offline", async () => {
    const b = fakeBrowser();
    b.registration.update.mockRejectedValue(new Error("offline"));
    start(b);
    leaveAndReturn();
    await settle();
  });

  it("says so when another tab moved onto it", () => {
    const b = fakeBrowser();
    const onReady = start(b);
    b.takeOver();
    expect(onReady).toHaveBeenCalled();
  });

  it("does not take the first ever install for an update", () => {
    const b = fakeBrowser({ controlled: false });
    const onReady = start(b);
    b.find();
    b.finish();
    b.takeOver();
    expect(onReady).not.toHaveBeenCalled();
    // The next one is.
    b.find();
    b.finish();
    expect(onReady).toHaveBeenCalled();
  });

  it("counts a takeover on a page opened with a hard reload", () => {
    // A hard reload skips the service worker, so nothing is in charge of the
    // page although the app is installed. The next takeover is an update.
    const b = fakeBrowser({ controlled: false, installed: true });
    const onReady = start(b);
    b.takeOver();
    expect(onReady).toHaveBeenCalled();
  });

  it("stops listening when it stops watching", () => {
    const b = fakeBrowser();
    const onReady = start(b);
    b.find();
    stop();
    b.finish();
    b.takeOver();
    leaveAndReturn();
    expect(onReady).not.toHaveBeenCalled();
    expect(b.registration.update).not.toHaveBeenCalled();
  });
});

describe("pressing Update now", () => {
  const press = (b: ReturnType<typeof fakeBrowser>) => {
    const reload = vi.fn();
    void updateNow(b.container as unknown as ServiceWorkerContainer, reload);
    return reload;
  };

  it("hands over to the waiting version, then reloads once", async () => {
    const b = fakeBrowser();
    const waiting = b.download(() => {});
    const reload = press(b);
    await settle();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    // Reloading before the handover would open the old version again.
    expect(reload).not.toHaveBeenCalled();
    b.takeOver();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not stop to look for something newer still", async () => {
    const b = fakeBrowser();
    b.download();
    const reload = press(b);
    await settle();
    expect(b.registration.update).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("just reloads when another tab already moved onto it", async () => {
    const reload = press(fakeBrowser());
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never leaves the button dead when the handover stalls", async () => {
    const b = fakeBrowser();
    b.download(() => {});
    const reload = press(b);
    await vi.advanceTimersByTimeAsync(60_000);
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

describe("while the browser is still getting ready", () => {
  it("notices another tab moving on before then", async () => {
    const b = fakeBrowser();
    let ready = () => {};
    const onReady = vi.fn();
    stop = keepUpToDate({
      container: b.container as unknown as ServiceWorkerContainer,
      register: () =>
        new Promise((resolve) => {
          ready = () =>
            resolve(b.registration as unknown as ServiceWorkerRegistration);
        }),
      onReady,
    });
    b.takeOver();
    ready();
    await settle();
    expect(onReady).toHaveBeenCalled();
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
    const onReady = vi.fn();
    stop = keepUpToDate({
      container: container as unknown as ServiceWorkerContainer,
      register: register as () => Promise<ServiceWorkerRegistration>,
      onReady,
    });
    return onReady;
  };

  it("tries again when you come back", async () => {
    const register = vi.fn(async () => refused());
    watch(register);
    await settle();
    expect(register).toHaveBeenCalledTimes(1);
    leaveAndReturn();
    await settle();
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("tries again after the browser could not register at all", async () => {
    const register = vi.fn(async () => {
      throw new Error("offline");
    });
    watch(register);
    await settle();
    leaveAndReturn();
    await settle();
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("then notices updates as usual, without taking the install for an update", async () => {
    const b = fakeBrowser({ controlled: false });
    const register = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(refused())
      .mockResolvedValue(b.registration);
    const onReady = watch(register, b.container);
    await settle();
    leaveAndReturn();
    await settle();
    b.takeOver();
    expect(onReady).not.toHaveBeenCalled();
    b.find();
    b.finish();
    expect(onReady).toHaveBeenCalled();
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
      leaveAndReturn();
      await settle();
      expect(register).toHaveBeenCalledTimes(1);
    },
  );

  it("does not start a second try while the first is still going", async () => {
    const register = vi.fn(() => new Promise(() => {}));
    watch(register);
    leaveAndReturn();
    await settle();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("stops for good, even while still registering", async () => {
    let done: (registration: unknown) => void = () => {};
    const b = fakeBrowser();
    const register = vi.fn(() => new Promise((r) => (done = r)));
    const onReady = watch(register, b.container);
    stop();
    done(b.registration);
    await settle();
    leaveAndReturn();
    b.takeOver();
    await settle();
    expect(register).toHaveBeenCalledTimes(1);
    expect(onReady).not.toHaveBeenCalled();
  });
});
