import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { APP_ICONS, THEME_PAGE_COLOR, iconFromAddress } from "../utils/appearance";

const pub = (file: string) => resolve(__dirname, "../../public", `.${file}`);

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}
const readManifest = (file: string) =>
  JSON.parse(readFileSync(pub(file), "utf-8")) as Record<string, unknown> & {
    icons: ManifestIcon[];
  };

/** Size, and the alpha of the very first pixel (the top-left corner). */
function readPng(file: string) {
  const png = readFileSync(pub(file));
  expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
  const colorType = png[25];
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    if (png.toString("ascii", at + 4, at + 8) === "IDAT")
      data.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  // Byte 0 is the row's filter; the first pixel of the first row is stored as
  // itself under every filter, because its neighbors count as zero.
  const firstRow = inflateSync(Buffer.concat(data));
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    // 6 is RGBA, 2 is RGB with no transparency at all.
    cornerAlpha: colorType === 6 ? firstRow[4] : colorType === 2 ? 255 : NaN,
  };
}

describe("home screen manifests", () => {
  const all = APP_ICONS.map((i) => [i.label, i] as const);

  it.each(all)("%s opens in its own window, in the app's colors", (_, icon) => {
    const m = readManifest(icon.manifest);
    expect(m.display).toBe("standalone");
    expect(m.background_color).toBe(THEME_PAGE_COLOR.light);
    expect(m.theme_color).toBe(THEME_PAGE_COLOR.light);
  });

  it("puts a discreet name under the discreet icons", () => {
    const names = APP_ICONS.map((i) => {
      const m = readManifest(i.manifest);
      expect(m.short_name).toBe(i.homeName);
      return [i.id, m.name, m.short_name];
    });
    // `name` counts too: Android shows it in the install dialog and in the
    // phone's list of apps.
    expect(names).toEqual([
      ["shot", "T-Shot Tracker", "T Tracker"],
      ["notebook", "Notebook", "Notebook"],
      ["lines", "Tracker", "Tracker"],
    ]);
  });

  it.each(all)("%s works from any path the app is hosted under", (_, icon) => {
    const m = readManifest(icon.manifest);
    for (const base of ["https://a.test/my-T-tracker/", "https://a.test/"]) {
      const at = new URL(icon.manifest.slice(1), base);
      const start = new URL(m.start_url as string, at);
      // An installed app can start with empty storage, so the address says
      // which icon it was added with.
      expect(iconFromAddress(start.hash) ?? "shot").toBe(icon.id);
      start.hash = "";
      expect(start.href).toBe(base);
      expect(new URL(m.scope as string, at).href).toBe(base);
      for (const i of m.icons)
        expect(new URL(i.src, at).href.startsWith(`${base}icons/`)).toBe(true);
    }
    // Left out on purpose. A phone resolves a relative `id` against the
    // DOMAIN, not this file, so "./" would claim the root of github.io. With
    // none, the id is start_url without its #, the same for all three.
    expect(m.id).toBeUndefined();
  });

  it.each(all)("%s has real 192 and 512 icons, and a maskable one", (_, icon) => {
    const { icons } = readManifest(icon.manifest);
    expect(icons.map((i) => [i.sizes, i.purpose])).toEqual([
      ["192x192", "any"],
      ["512x512", "any"],
      ["512x512", "maskable"],
    ]);
    for (const i of icons) {
      expect(i.type).toBe("image/png");
      expect(i.src).toContain(icon.id);
      const png = readPng(`/${i.src}`);
      expect(`${png.width}x${png.height}`).toBe(i.sizes);
      // Android cuts its own shape out of a maskable icon, so it must reach
      // every edge: rounded corners would show as gaps.
      expect(png.cornerAlpha).toBe(i.purpose === "maskable" ? 255 : 0);
    }
  });
});
