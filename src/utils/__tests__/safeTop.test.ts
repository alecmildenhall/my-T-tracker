import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdSafeTop } from "../safeTop";

const root = document.documentElement;
let stop = () => {};

/** A phone of this size, saying this much of the top belongs to the clock. */
function turnTo(width: number, height: number, reported: number) {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  root.style.setProperty("--safe-top-now", `${reported}px`);
  window.dispatchEvent(new Event("resize"));
}
const held = () => root.style.getPropertyValue("--safe-top-seen");

describe("holdSafeTop", () => {
  beforeEach(() => {
    vi.stubGlobal("innerWidth", 393);
    vi.stubGlobal("innerHeight", 852);
    root.style.setProperty("--safe-top-now", "59px");
    stop = holdSafeTop();
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    root.removeAttribute("style");
  });

  it("keeps the clock's space when an iPhone forgets it after a turn", () => {
    turnTo(852, 393, 0);
    turnTo(393, 852, 0);
    expect(held()).toBe("59px");
  });

  it("holds nothing sideways, where there is no clock", () => {
    turnTo(852, 393, 0);
    expect(held()).toBe("0px");
  });

  it("does not learn the upright space as the sideways one, if it is reported late", () => {
    turnTo(852, 393, 59);
    expect(held()).toBe("0px");
  });

  it("adds no space where the phone never reported any", () => {
    stop();
    root.style.setProperty("--safe-top-now", "0px");
    stop = holdSafeTop();
    turnTo(852, 393, 0);
    turnTo(393, 852, 0);
    expect(held()).toBe("0px");
  });

  it("does not carry it over to a window of another width", () => {
    turnTo(320, 852, 0);
    expect(held()).toBe("0px");
  });
});
