import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followPhoneTextSize } from "../phoneTextSize";

const root = document.documentElement;
let stop = () => {};
/** What iOS makes its body text, in px. 17 is the usual setting. */
let body = 17;
let resized = () => {};

const realStyle = window.getComputedStyle.bind(window);

function phone({ iOS = true } = {}) {
  vi.stubGlobal("CSS", { supports: () => iOS });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      seen: () => void;
      constructor(seen: () => void) {
        this.seen = seen;
      }
      observe(el: HTMLElement) {
        if (el.dataset.textSize !== undefined) resized = this.seen;
      }
      disconnect() {
        resized = () => {};
      }
    },
  );
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
    (el as HTMLElement).dataset.textSize === undefined
      ? realStyle(el, pseudo)
      : ({ fontSize: `${body}px` } as CSSStyleDeclaration),
  );
}
const set = (px: number) => {
  body = px;
  resized();
};
const percent = () => parseFloat(root.style.fontSize);

describe("followPhoneTextSize", () => {
  beforeEach(() => {
    body = 17;
    phone();
  });
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    root.removeAttribute("style");
  });

  it("changes nothing at the usual size", () => {
    stop = followPhoneTextSize();
    expect(root.style.fontSize).toBe("");
  });

  it("tells the stylesheet, so tabs and big titles grow less only on an iPhone", () => {
    stop = followPhoneTextSize();
    expect(root.dataset.phoneText).toBeDefined();
    stop();
    expect(root.dataset.phoneText).toBeUndefined();
    phone({ iOS: false });
    stop = followPhoneTextSize();
    expect(root.dataset.phoneText).toBeUndefined();
  });

  it("opens at the size the phone is set to", () => {
    body = 23; // the largest regular size
    stop = followPhoneTextSize();
    expect(percent()).toBeCloseTo((23 / 17) * 100);
  });

  it("follows a change while the app is open, and back again", () => {
    stop = followPhoneTextSize();
    set(21);
    expect(percent()).toBeCloseTo((21 / 17) * 100);
    set(17);
    expect(root.style.fontSize).toBe("");
  });

  it("looks again when you come back from Settings", () => {
    stop = followPhoneTextSize();
    body = 21;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(percent()).toBeCloseTo((21 / 17) * 100);
  });

  it("stops at twice the usual size, the most the app has been checked at", () => {
    body = 53;
    stop = followPhoneTextSize();
    expect(percent()).toBe(200);
  });

  it("gets only a little smaller, since small print is small already", () => {
    body = 14;
    stop = followPhoneTextSize();
    expect(percent()).toBe(90);
  });

  it("keeps the last size if the phone's can't be read", () => {
    body = 21;
    stop = followPhoneTextSize();
    set(NaN);
    set(0);
    expect(percent()).toBeCloseTo((21 / 17) * 100);
  });

  it("leaves other phones and computers alone", () => {
    phone({ iOS: false });
    body = 23;
    const before = document.body.childElementCount;
    stop = followPhoneTextSize();
    expect(root.style.fontSize).toBe("");
    expect(document.body.childElementCount).toBe(before);
  });

  it("cleans up after itself", () => {
    body = 23;
    const before = document.body.childElementCount;
    followPhoneTextSize()();
    expect(root.style.fontSize).toBe("");
    expect(document.body.childElementCount).toBe(before);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(root.style.fontSize).toBe("");
  });
});
