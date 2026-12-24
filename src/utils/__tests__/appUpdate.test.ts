import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAY_MS, JUST_OPENED_MS, keepUpToDate, reloadIntoNewest, watchForUpdates } from "../appUpdate";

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
  const registration = Object.assign(new EventTarget(), {
    active: installed ? {} : null,
    waiting: null as { postMessage: ReturnType<typeof vi.fn> } | null,
    installing: null as (EventTarget & { state: string }) | null,
    update: vi.fn(async () => {}),
  });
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
const leaveFor = (ms: number) => {
  setVisibility("hidden");
  vi.setSystemTime(Date.now() + ms);
  setVisibility("visible");
};

let stop = () => {};
let changeScreen = () => {};
const cameBack = vi.fn(() => {
  used = false;
});
// Whether anything on the screen being looked at has been used.
let used = false;
const start = (
  b: ReturnType<typeof fakeBrowser>,
  isSafe: () => boolean = () => true,
) => {
  const reload = vi.fn();
  ({ stop, screenChanged: changeScreen } = watchForUpdates({
    container: b.container as unknown as ServiceWorkerContainer,
    registration: b.registration as unknown as ServiceWorkerRegistration,
    isSafe,
    isUnused: () => !used,
    cameBack,
    reload,
  }));
  return reload;
};

beforeEach(() => {
  used = false;
  sessionStorage.clear();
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
    used = true;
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
    used = true;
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

// A browser tab is often reloaded and rarely closed, and the browser keeps the
// old version running through any number of reloads (Alec, 2026-12-24: the live
// site showed him last week's app).
describe("a page that was only just opened", () => {
  it("moves onto a version that was already waiting", () => {
    const b = fakeBrowser();
    const waiting = b.download();
    const reload = start(b);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("moves onto one that finishes downloading straight after", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.find();
    expect(reload).not.toHaveBeenCalled();
    b.finish();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("notices a download that began before it was watching", () => {
    const b = fakeBrowser();
    b.find();
    const reload = start(b);
    b.finish();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  // Alec, 2026-12-24: people tap as soon as the app opens, so waiting for ten
  // seconds without a touch meant it hardly ever moved.
  it.each(["pointerdown", "keydown", "touchstart", "wheel", "click"])(
    "still moves after a %s that would lose nothing",
    (event) => {
      const b = fakeBrowser();
      const reload = start(b);
      b.find();
      window.dispatchEvent(new Event(event));
      b.finish();
      expect(reload).toHaveBeenCalledTimes(1);
    },
  );

  it("leaves a screen that is being used alone, then moves on the next one", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.find();
    used = true;
    b.finish();
    expect(b.registration.waiting!.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    used = false;
    changeScreen();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("counts using the screen during the handover", () => {
    const b = fakeBrowser();
    b.download(() => {});
    const reload = start(b);
    used = true;
    b.takeOver();
    expect(reload).not.toHaveBeenCalled();
    // The next screen finishes the move, once the loop guard allows it.
    used = false;
    vi.advanceTimersByTime(60_000);
    changeScreen();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves it alone once someone has had time to start reading", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.find();
    vi.advanceTimersByTime(JUST_OPENED_MS);
    b.finish();
    expect(reload).not.toHaveBeenCalled();
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("moves on the next screen when the download took longer", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.find();
    vi.advanceTimersByTime(JUST_OPENED_MS);
    b.finish();
    changeScreen();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("changes screens without a reload when nothing is new, or not safe", () => {
    const b = fakeBrowser();
    let safe = true;
    const reload = start(b, () => safe);
    changeScreen();
    vi.advanceTimersByTime(JUST_OPENED_MS);
    b.download();
    safe = false;
    changeScreen();
    expect(reload).not.toHaveBeenCalled();
  });

  // The tab they are on comes back; the app itself always opens on Home.
  it("asks to keep the screen when it moves while in use, not on a return", () => {
    const b = fakeBrowser();
    b.download();
    expect(start(b)).toHaveBeenCalledWith({ keepScreen: true });
    stop();
    const later = fakeBrowser();
    const reload = start(later);
    later.download();
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledWith({ keepScreen: false });
  });

  it("leaves it alone after a short trip away", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.find();
    leaveFor(1000);
    b.finish();
    expect(reload).not.toHaveBeenCalled();
  });

  it("leaves it alone while something would be lost", () => {
    const b = fakeBrowser();
    const waiting = b.download();
    const reload = start(b, () => false);
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  // Two tabs opened together: whichever asks first moves both.
  it("moves when another tab asked for the new version", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.takeOver();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not move for another tab while in use", () => {
    const b = fakeBrowser();
    const reload = start(b);
    used = true;
    b.takeOver();
    expect(reload).not.toHaveBeenCalled();
  });

  // While a publish spreads, one server can offer the new version and the next
  // the old one, and each looks like an update to the other.
  it("reloads itself only once in a row", () => {
    const first = fakeBrowser();
    first.download();
    expect(start(first)).toHaveBeenCalledTimes(1);
    stop();
    vi.advanceTimersByTime(2000);

    const second = fakeBrowser();
    second.download();
    const again = start(second);
    expect(again).not.toHaveBeenCalled();
    second.takeOver();
    expect(again).not.toHaveBeenCalled();
    stop();
    vi.advanceTimersByTime(60_000);

    const later = fakeBrowser();
    later.download();
    expect(start(later)).toHaveBeenCalledTimes(1);
  });

  it("stays put if it can't remember having reloaded", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    const b = fakeBrowser();
    b.download();
    expect(start(b)).not.toHaveBeenCalled();
  });

  it("does not take the first ever install for an update", () => {
    const b = fakeBrowser({ controlled: false });
    const reload = start(b);
    b.find();
    b.finish();
    expect(b.registration.waiting!.postMessage).not.toHaveBeenCalled();
    b.takeOver();
    expect(reload).not.toHaveBeenCalled();
  });
});

// Most people never close a tab in Safari (Alec, 2026-12-24). A phone's paused
// tab only looks for a new version once it is back on screen.
describe("an old tab, come back to after a while", () => {
  it("moves onto a version it only finds on coming back", () => {
    const b = fakeBrowser();
    const reload = start(b);
    leaveFor(AWAY_MS);
    b.find();
    b.finish();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("moves even if it was used before leaving", () => {
    const b = fakeBrowser();
    const reload = start(b);
    used = true;
    leaveFor(1000); // a short trip changes nothing
    expect(used).toBe(true);
    leaveFor(AWAY_MS);
    b.find();
    b.finish();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves it alone while in use again", () => {
    const b = fakeBrowser();
    const reload = start(b);
    leaveFor(AWAY_MS);
    b.find();
    used = true;
    b.finish();
    expect(reload).not.toHaveBeenCalled();
  });

  it("leaves it alone once someone has had time to start reading", () => {
    const b = fakeBrowser();
    const reload = start(b);
    leaveFor(AWAY_MS);
    b.find();
    vi.advanceTimersByTime(JUST_OPENED_MS);
    b.finish();
    expect(reload).not.toHaveBeenCalled();
  });

  it("leaves it alone while something would be lost", () => {
    const b = fakeBrowser();
    const reload = start(b, () => false);
    leaveFor(AWAY_MS);
    b.find();
    b.finish();
    expect(reload).not.toHaveBeenCalled();
  });

  it("stops listening when it stops watching", () => {
    const b = fakeBrowser();
    const reload = start(b);
    leaveFor(AWAY_MS);
    b.find();
    stop();
    b.finish();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("while the browser is still getting ready", () => {
  const open = () => {
    const b = fakeBrowser();
    let ready = () => {};
    const reload = vi.fn();
    ({ stop } = keepUpToDate({
      container: b.container as unknown as ServiceWorkerContainer,
      register: () =>
        new Promise((resolve) => {
          ready = () =>
            resolve(b.registration as unknown as ServiceWorkerRegistration);
        }),
      isSafe: () => true,
      isUnused: () => !used,
      reload,
    }));
    const finish = async () => {
      ready();
      await vi.advanceTimersByTimeAsync(0);
    };
    return { b, reload, ready: finish };
  };

  it("moves onto a waiting version once it is ready", async () => {
    const { b, reload, ready } = open();
    b.download();
    await ready();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("counts using the screen before then", async () => {
    const { b, reload, ready } = open();
    b.download();
    used = true;
    await ready();
    expect(reload).not.toHaveBeenCalled();
  });

  it("counts leaving the page before then", async () => {
    const { b, reload, ready } = open();
    b.download();
    leaveFor(1000);
    await ready();
    expect(reload).not.toHaveBeenCalled();
  });

  it("counts the time that took", async () => {
    const { b, reload, ready } = open();
    b.download();
    vi.advanceTimersByTime(JUST_OPENED_MS);
    await ready();
    expect(reload).not.toHaveBeenCalled();
  });

  it("notices another tab moving on before then", async () => {
    const { b, reload, ready } = open();
    Object.assign(b.container, { controller: { newer: true } });
    b.takeOver();
    await ready();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("moves on the next return if it was in use by then", async () => {
    const { b, reload, ready } = open();
    used = true;
    Object.assign(b.container, { controller: { newer: true } });
    b.takeOver();
    await ready();
    expect(reload).not.toHaveBeenCalled();
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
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
    ({ stop } = keepUpToDate({
      container: container as unknown as ServiceWorkerContainer,
      register: register as () => Promise<ServiceWorkerRegistration>,
      isSafe: () => true,
      isUnused: () => true,
      reload,
    }));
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
