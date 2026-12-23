import { afterEach, describe, expect, it, vi } from "vitest";
import {
  appKeepsItsOwnShots,
  deviceKind,
  isAppleMobile,
  isMobileSafari,
  isOnHomeScreen,
} from "../device";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const MAC_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const MAC_FIREFOX =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

describe("isAppleMobile", () => {
  it.each([
    ["iPhone, Safari", IPHONE, 5, true],
    ["iPhone, Chrome", IPHONE_CHROME, 5, true],
    // An iPad, and an iPhone asking for desktop sites, both call themselves a
    // Mac. No Mac has a touch screen, which is what gives them away.
    ["iPad, calling itself a Mac", MAC, 5, true],
    ["a real Mac", MAC, 0, false],
    ["Android", ANDROID, 5, false],
    ["a Windows touch laptop", WINDOWS, 10, false],
  ])("%s", (_name, userAgent, maxTouchPoints, expected) => {
    expect(isAppleMobile({ userAgent, maxTouchPoints })).toBe(expected);
  });
});

describe("appKeepsItsOwnShots", () => {
  it.each([
    ["iPhone, Safari", IPHONE, 5, true],
    ["iPhone, Chrome", IPHONE_CHROME, 5, true],
    // Safari's "Add to Dock" makes an app with data of its own, like iPhone.
    ["Mac, Safari", MAC, 0, true],
    ["Mac, Chrome", MAC_CHROME, 0, false],
    ["Mac, Firefox", MAC_FIREFOX, 0, false],
    ["Android", ANDROID, 5, false],
    ["Windows", WINDOWS, 0, false],
  ])("%s", (_name, userAgent, maxTouchPoints, expected) => {
    expect(appKeepsItsOwnShots({ userAgent, maxTouchPoints })).toBe(expected);
  });
});

describe("isOnHomeScreen", () => {
  afterEach(() => vi.unstubAllGlobals());
  const displayMode = (mode: string) =>
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q === `(display-mode: ${mode})`,
    }));

  it("is true for an installed app, false in a browser tab", () => {
    displayMode("standalone");
    expect(isOnHomeScreen()).toBe(true);
    displayMode("browser");
    expect(isOnHomeScreen()).toBe(false);
  });

  it("believes iPhone's own answer too", () => {
    displayMode("browser");
    vi.stubGlobal("navigator", { standalone: true });
    expect(isOnHomeScreen()).toBe(true);
  });

  it("is false where the browser can't say", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(isOnHomeScreen()).toBe(false);
  });
});

describe("deviceKind and isMobileSafari", () => {
  const nav = (userAgent: string, maxTouchPoints = 5) => ({ userAgent, maxTouchPoints });
  const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  it.each([
    ["Safari on iPhone", nav(`${IOS} Version/18.0 Mobile/15E148 Safari/604.1`), "iphone", true],
    ["Safari on iPad", nav("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"), "iphone", true],
    ["Chrome on iPhone", nav(`${IOS} CriOS/131.0 Mobile/15E148 Safari/604.1`), "iphone", false],
    ["Firefox on iPhone", nav(`${IOS} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`), "iphone", false],
    ["Edge on iPhone", nav(`${IOS} Version/18.0 EdgiOS/131.0 Mobile/15E148 Safari/604.1`), "iphone", false],
    ["Chrome on Android", nav("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"), "android", false],
    ["Safari on a Mac", nav("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", 0), "computer", false],
    ["Chrome on Windows", nav("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", 0), "computer", false],
  ] as const)("%s", (_, n, kind, safari) => {
    expect(deviceKind(n)).toBe(kind);
    expect(isMobileSafari(n)).toBe(safari);
  });
});
