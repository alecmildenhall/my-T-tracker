import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepScreen, takeScreen } from "../keepScreen";

const TRENDS = { view: "history", segment: "list", range: "1y" } as const;

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("staying on the same screen through an update", () => {
  it("gives the screen back once", () => {
    keepScreen(TRENDS);
    expect(takeScreen()).toEqual(TRENDS);
    // A second opening starts on Home, and so does a version that crashed.
    expect(takeScreen()).toBeNull();
  });

  it("has nothing to give on an ordinary opening", () => {
    expect(takeScreen()).toBeNull();
  });

  it("goes out of date, so a later opening starts on Home", () => {
    vi.useFakeTimers();
    keepScreen(TRENDS);
    vi.advanceTimersByTime(60_000);
    expect(takeScreen()).toBeNull();
  });

  it.each(["nonsense", '{"view":"gone","at":0}', "null", "3"])(
    "ignores %s",
    (stored) => {
      keepScreen(TRENDS);
      const key = sessionStorage.key(0)!;
      const at = Date.now();
      sessionStorage.setItem(key, stored.replace('"at":0', `"at":${at}`));
      expect(takeScreen()).toBeNull();
    },
  );

  it("opens on Home when it can't be kept", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    keepScreen(TRENDS);
    expect(takeScreen()).toBeNull();
  });
});
