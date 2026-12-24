import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ICONS } from "../utils/appearance";
import { decodePng } from "../test/png";

const root = resolve(__dirname, "../..");
const readRoot = (file: string) => readFileSync(resolve(root, file), "utf-8");

/**
 * The favicon is the app's most public surface -- a browser tab, a home screen,
 * the app switcher -- and it fails silently: SVG is strict XML, so a malformed
 * file is not a broken drawing, it is nothing at all, and the tab falls back to
 * a blank page glyph. That is exactly what shipped for a moment here, from a
 * `--` inside an XML comment, which is illegal and which every editor and the
 * build were perfectly happy with.
 *
 * So this asserts the outcome the icon exists for -- it parses, and the document
 * actually points at it -- rather than that a file is present.
 */
describe("app icons", () => {
  it.each(APP_ICONS.map((i) => [i.label, i] as const))(
    "%s is well-formed XML with an <svg> root",
    (_, icon) => {
      const parsed = new DOMParser().parseFromString(
        readRoot(`public${icon.svg}`),
        "image/svg+xml"
      );
      expect(parsed.querySelector("parsererror")).toBeNull();
      expect(parsed.documentElement.tagName).toBe("svg");
    }
  );

  it.each(APP_ICONS.map((i) => [i.label, i] as const))(
    "%s has a real 180 by 180 PNG for the iOS home screen",
    (_, icon) => {
      // iOS ignores SVG here; with no PNG it has used a screenshot of the page,
      // which on this app would put the recent shots on the home screen.
      const png = readFileSync(resolve(root, `public${icon.png}`));
      expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(180);
      expect(png.readUInt32BE(20)).toBe(180);
    }
  );

  it("starts on the Shot icon in index.html, under the app's own name", () => {
    const html = readRoot("index.html");
    expect(html).toContain(`href="${APP_ICONS[0].svg}"`);
    expect(html).toContain(`href="${APP_ICONS[0].png}"`);
    expect(html).toContain(
      `<meta name="apple-mobile-web-app-title" content="${APP_ICONS[0].homeName}" />`,
    );
    expect(html).toContain("<title>T-Shot Tracker</title>");
  });

  // Safari reads the first manifest a page links, as soon as it is linked, and
  // keeps it for as long as the page is open. One in index.html is always
  // Shot's, so the discreet icons were added to an iPhone as "T Tracker".
  it("links no manifest in index.html, where Safari would keep it for good", () => {
    const page = new DOMParser().parseFromString(readRoot("index.html"), "text/html");
    expect(page.querySelector('link[rel="manifest"]')).toBeNull();
    // Without one, an iPhone before iOS 26 needs this to open it as an app.
    expect(
      page.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute("content"),
    ).toBe("yes");
  });

  it("asks for the space around the notch and home bar, and still allows zoom", () => {
    const page = new DOMParser().parseFromString(readRoot("index.html"), "text/html");
    const viewport = page.querySelector('meta[name="viewport"]')?.getAttribute("content");
    expect(viewport).toContain("viewport-fit=cover");
    expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
  });
});

/**
 * A phone in dark mode redraws the icon itself, and a web app can't give it a
 * dark one. On an iPhone it swapped the background for near-black and kept the
 * drawing, and dark teal on near-black was hard to see (Alec, 2026-12-24). It
 * could also tint the drawing with the background's color, or change nothing.
 * So this checks both colors against near-black, on the pixels a phone gets.
 */
describe("app icons on a home screen", () => {
  type Rgb = [number, number, number];
  const luminance = (rgb: Rgb) => {
    const [r, g, b] = rgb
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: Rgb, b: Rgb) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const NEAR_BLACK: Rgb = [0x1f, 0x1f, 0x1f];

  const files = APP_ICONS.flatMap((i) => [
    [i.label, "iPhone", i.png] as const,
    [i.label, "Android", i.png.replace("180", "maskable-512")] as const,
  ]);

  function look(file: string) {
    const { width, height, at } = decodePng(readFileSync(resolve(root, `public${file}`)));
    const background = at(0, 0);
    let drawing = background;
    let [left, right, top, bottom, reach] = [width, 0, height, 0, 0];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const pixel = at(x, y);
        const c = contrast(pixel, background);
        if (c > contrast(drawing, background)) drawing = pixel;
        if (c < 1.5) continue;
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
        reach = Math.max(reach, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2));
      }
    return {
      background,
      drawing,
      // All as a share of the icon's width.
      middleX: (left + right) / 2 / width,
      middleY: (top + bottom) / 2 / height,
      size: Math.max(right - left, bottom - top) / width,
      reach: reach / width,
    };
  }

  it.each(files)("%s on %s stands out in light and dark mode", (_, __, file) => {
    const { background, drawing } = look(file);
    expect(contrast(drawing, background)).toBeGreaterThanOrEqual(3);
    expect(contrast(drawing, NEAR_BLACK)).toBeGreaterThanOrEqual(3);
    expect(contrast(background, NEAR_BLACK)).toBeGreaterThanOrEqual(3);
  });

  it.each(files)("%s on %s is centered, big enough, and never cut off", (_, __, file) => {
    const { middleX, middleY, size, reach } = look(file);
    expect(Math.abs(middleX - 0.5)).toBeLessThan(0.01);
    expect(Math.abs(middleY - 0.5)).toBeLessThan(0.01);
    expect(size).toBeGreaterThan(0.55);
    // Android may crop to a circle 80% as wide as the icon.
    expect(reach).toBeLessThanOrEqual(0.4);
  });
});
