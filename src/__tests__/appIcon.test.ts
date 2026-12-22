import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ICONS } from "../utils/appearance";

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
