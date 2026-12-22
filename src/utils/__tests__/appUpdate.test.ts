import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAY_MS, watchForUpdates } from "../appUpdate";

// The browser's side of an update, driven by hand: `waiting` is a new version
// that has finished downloading, and taking it over fires `controllerchange`.
function fakeBrowser({ controlled = true } = {}) {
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

  it("reloads once per version", () => {
    const b = fakeBrowser();
    const reload = start(b);
    b.download();
    leaveFor(AWAY_MS);
    leaveFor(AWAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
