import { createHash } from "node:crypto";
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

/**
 * Every icon file that is or has been live, by address, with a fingerprint of its picture.
 * Add a new picture's line here when it ships, and never edit one.
 */
const PUBLISHED: Record<string, string> = {
  "icons/lines-180.png": "73ec2c2c1e110ac3",
  "icons/lines-192.png": "5b7d9106dfed0b39",
  "icons/lines-512.png": "803271a9d9c16ff3",
  "icons/lines-maskable-512.png": "b1457da93df6255a",
  "icons/notebook-180.png": "2ac357d4401c7c29",
  "icons/notebook-192.png": "0c7d22f9b73ac190",
  "icons/notebook-512.png": "b226ae77ec4f7e0b",
  "icons/notebook-maskable-512.png": "02e06c455c3dda27",
  "icons/shot-180.png": "f186a48e7aa350e3",
  "icons/shot-192.png": "704b36847a8a222e",
  "icons/shot-512.png": "e6f53da3af2793a7",
  "icons/shot-maskable-512.png": "514b7aee97f1790c",
  "icons/2/lines-180.png": "df5dade3ff021554",
  "icons/2/lines-192.png": "0faca42a8535dd65",
  "icons/2/lines-512.png": "0c6bf5271d0c0d14",
  "icons/2/lines-maskable-512.png": "b06d901a2ed3a16f",
  "icons/2/notebook-180.png": "ce4ec5a268197b54",
  "icons/2/notebook-192.png": "709456d3d81c1c14",
  "icons/2/notebook-512.png": "310a6db3b20a88f5",
  "icons/2/notebook-maskable-512.png": "8172585bbf4b3aff",
  "icons/2/shot-180.png": "0f7cf00a7fa386c7",
  "icons/2/shot-192.png": "db6f90af924d00b5",
  "icons/2/shot-512.png": "7e3b907bf30bffc6",
  "icons/2/shot-maskable-512.png": "03995ebf2877f0fe",
  "icons/lines.svg": "b851908882ce4316",
  "icons/notebook.svg": "a8b3e8ec3e1fd03b",
  "icons/shot.svg": "98edf2722f13c605",
  "icons/2/lines.svg": "610d5dd7132b83b6",
  "icons/2/notebook.svg": "1196ea9c88de2d24",
  "icons/2/shot.svg": "8f45ac92437921dc",
};

// Chrome never looks again at an icon address it already has, so a new picture
// at an old address never reaches a phone with the app installed.
// https://developer.chrome.com/blog/improvements-to-web-app-updates
// The old ones stay, because a page opened before an update still points at
// them, for the pictures it shows and for adding the app from it.
describe("a new picture gets a new address", () => {
  it.each(Object.entries(PUBLISHED))("%s is still there, and never redrawn in place", (path, print) => {
    const file = resolve(root, "public", path);
    const now = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
    expect(now, `${path} changed: move the icons to a new folder instead`).toBe(print);
  });

  it.each(APP_ICONS.map((i) => [i.label, i] as const))(
    "%s has every picture it uses on record",
    (_, icon) => {
      const manifest = JSON.parse(readRoot(`public/manifest-${icon.id}.webmanifest`));
      const used = [
        icon.png.replace(/^\//, ""),
        icon.svg.replace(/^\//, ""),
        ...manifest.icons.map((i: { src: string }) => i.src),
      ];
      expect(used).toHaveLength(5);
      expect(used.filter((path) => !(path in PUBLISHED))).toEqual([]);
    },
  );
});
