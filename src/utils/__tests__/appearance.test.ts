// src/utils/__tests__/appearance.test.ts
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_ICONS,
  THEME_PAGE_COLOR,
  applyAppIcon,
  applyTheme,
  iconFromAddress,
  resolveTheme,
  sanitizeDisplaySettings,
} from "../appearance";
import { STORAGE_KEYS } from "../../storageKeys";

const meta = (name: string) =>
  document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML =
    '<meta name="theme-color" content="#000000">' +
    '<meta name="color-scheme" content="dark">' +
    '<link rel="icon" type="image/svg+xml" href="/icons/2/shot.svg">' +
    '<link rel="apple-touch-icon" href="/icons/2/shot-180.png">' +
    '<meta name="apple-mobile-web-app-title" content="T Tracker">';
  delete document.documentElement.dataset.theme;
});
afterEach(() => {
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("resolveTheme", () => {
  it("follows the device when set to Match my device", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("ignores the device once someone picks Light or Dark", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("applyTheme", () => {
  it("marks the page and tints the browser's own chrome to match", () => {
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(meta("theme-color")?.content).toBe(THEME_PAGE_COLOR.light);
    expect(meta("color-scheme")?.content).toBe("light");

    applyTheme("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(meta("theme-color")?.content).toBe(THEME_PAGE_COLOR.dark);
    expect(meta("color-scheme")?.content).toBe("dark");
  });

  it("uses each theme's own page color, the same one the stylesheet paints", () => {
    // The browser bar and the canvas behind an overscroll bounce must match the
    // page, or scrolling past the top shows a band of the wrong color.
    const css = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");
    for (const theme of ["light", "dark"] as const) {
      const block = new RegExp(
        `:root\\[data-theme="?${theme}"?\\]\\s*\\{([^}]*)\\}`,
      ).exec(css)?.[1];
      expect(block, `no :root[data-theme=${theme}] block`).toBeDefined();
      const bg = /--bg:\s*(#[0-9a-fA-F]{6})/.exec(block ?? "")?.[1];
      expect(bg?.toLowerCase()).toBe(THEME_PAGE_COLOR[theme]);
    }
  });
});

describe("sanitizeDisplaySettings", () => {
  it("keeps known values", () => {
    expect(
      sanitizeDisplaySettings({ appearance: "dark", appIcon: "notebook" }),
    ).toEqual({ appearance: "dark", appIcon: "notebook" });
  });

  it("drops anything it does not recognise rather than guessing", () => {
    expect(
      sanitizeDisplaySettings({ appearance: "sepia", appIcon: "syringe" }),
    ).toEqual({});
    expect(sanitizeDisplaySettings(null)).toEqual({});
    expect(sanitizeDisplaySettings("dark")).toEqual({});
    expect(sanitizeDisplaySettings([])).toEqual({});
  });
});

describe("APP_ICONS", () => {
  it("offers Shot first, then the two discreet ones", () => {
    expect(APP_ICONS.map((i) => [i.id, i.label])).toEqual([
      ["shot", "Shot"],
      ["notebook", "Notebook"],
      ["lines", "Lines and dots"],
    ]);
  });

  it("ships every icon file it points at, as SVG for tabs and PNG for iOS", () => {
    // iOS ignores SVG for the home screen icon, so each needs a 180px PNG.
    for (const icon of APP_ICONS) {
      for (const href of [icon.svg, icon.png]) {
        expect(href.startsWith("/")).toBe(true);
        expect(() =>
          readFileSync(`${process.cwd()}/public${href}`),
        ).not.toThrow();
      }
      expect(icon.svg).toMatch(/\.svg$/);
      expect(icon.png).toMatch(/\.png$/);
    }
  });
});

describe("iconFromAddress", () => {
  it("knows the icons by name, and nothing else", () => {
    expect(iconFromAddress("#notebook")).toBe("notebook");
    expect(iconFromAddress("#lines")).toBe("lines");
    expect(iconFromAddress("")).toBeUndefined();
    expect(iconFromAddress("#main-content")).toBeUndefined();
  });
});

describe("applyAppIcon", () => {
  it("points the tab icon and the home screen icon at the chosen drawing", () => {
    applyAppIcon("notebook");
    const notebook = APP_ICONS.find((i) => i.id === "notebook")!;
    expect(
      document.head.querySelector('link[rel="icon"]')?.getAttribute("href"),
    ).toBe(notebook.svg);
    const touch = document.head.querySelectorAll('link[rel="apple-touch-icon"]');
    expect(touch).toHaveLength(1);
    expect(touch[0].getAttribute("href")).toBe(notebook.png);
    // Android reads the icon and name from the manifest instead.
    const manifests = document.head.querySelectorAll('link[rel="manifest"]');
    expect(manifests).toHaveLength(1);
    expect(manifests[0].getAttribute("href")).toBe(notebook.manifest);
    expect(meta("apple-mobile-web-app-title")?.content).toBe("Notebook");
    // The browser tab, history and an installed app's window bar show this.
    expect(document.title).toBe("Notebook");

    // Switching again reuses the same links instead of piling up new ones.
    applyAppIcon("shot");
    expect(document.head.querySelectorAll('link[rel="icon"]')).toHaveLength(1);
    expect(
      document.head.querySelectorAll('link[rel="apple-touch-icon"]'),
    ).toHaveLength(1);
    expect(
      document.head.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"),
    ).toBe(APP_ICONS[0].png);
    expect(document.title).toBe("T-Shot Tracker");
  });
});

// iPhone, iPad and Mac Safari keep the first manifest a page links, so a choice
// made afterwards never reaches the copy being added. With none, they take the
// name and icon from the page as it is now, and open the address it shows.
describe("applyAppIcon in Safari", () => {
  const safari = {
    iPhone:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
    "Chrome on iPhone":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/144.0 Mobile/15E148 Safari/604.1",
    Mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  };

  it.each(Object.entries(safari))(
    "on %s, puts the choice in the page and its address, with no manifest",
    (_, userAgent) => {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
      window.history.replaceState({ kept: true }, "", "/app/?a=1");
      for (const id of ["notebook", "lines"] as const) {
        applyAppIcon(id);
        const icon = APP_ICONS.find((i) => i.id === id)!;
        expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
        expect(meta("apple-mobile-web-app-title")?.content).toBe(icon.homeName);
        expect(window.location.href).toMatch(/\/app\/\?a=1#/);
        // What the new copy will read to know its own icon.
        expect(iconFromAddress(window.location.hash)).toBe(id);
      }
      // The entry Back relies on (useBackToClose) is left as it was.
      expect(window.history.state).toEqual({ kept: true });
      applyAppIcon("shot");
      expect(window.location.href).toMatch(/\/app\/\?a=1$/);
    },
  );

  it("leaves the address alone inside the installed app", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(safari.iPhone);
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q === "(display-mode: standalone)",
    }));
    window.history.replaceState(null, "", "/#notebook");
    applyAppIcon("lines");
    expect(window.location.hash).toBe("#notebook");
  });

  it("leaves other browsers' address alone, since they read the manifest", () => {
    applyAppIcon("notebook");
    expect(window.location.hash).toBe("");
  });
});

describe("the pre-paint script in index.html", () => {
  // It runs before React, so the first frame is already in the right theme
  // (no flash of dark on a light phone, or the reverse). It cannot import
  // resolveTheme, so it is executed here and held to the same answers.
  const html = readFileSync(`${process.cwd()}/index.html`, "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];

  const run = (stored: string | null, prefersDark: boolean, hash = "") => {
    document.title = "T-Shot Tracker";
    delete document.documentElement.dataset.theme;
    localStorage.clear();
    if (stored !== null) localStorage.setItem(STORAGE_KEYS.display, stored);
    const mm = (q: string) =>
      ({ matches: q.includes("dark") && prefersDark }) as MediaQueryList;
    new Function("window", "localStorage", "document", script ?? "")(
      { matchMedia: mm, location: { hash } },
      localStorage,
      document,
    );
    return document.documentElement.dataset.theme;
  };

  it("exists, inline, ahead of the app bundle", () => {
    expect(script).toBeDefined();
    expect(html.indexOf(script!)).toBeLessThan(html.indexOf("/src/main.tsx"));
  });

  it("reads the same storage key the app writes", () => {
    expect(script).toContain(STORAGE_KEYS.display);
  });

  it("agrees with resolveTheme for every setting and device", () => {
    for (const appearance of ["system", "light", "dark"] as const) {
      for (const dark of [true, false]) {
        expect(run(JSON.stringify({ appearance }), dark)).toBe(
          resolveTheme(appearance, dark),
        );
      }
    }
  });

  it("tints the browser bar and picks the icon exactly as the app does", () => {
    for (const theme of ["light", "dark"] as const) {
      run(JSON.stringify({ appearance: theme }), false);
      expect(meta("theme-color")?.content).toBe(THEME_PAGE_COLOR[theme]);
      expect(meta("color-scheme")?.content).toBe(theme);
    }
    for (const icon of APP_ICONS) {
      run(JSON.stringify({ appIcon: icon.id }), false);
      expect(
        document.head.querySelector('link[rel="icon"]')?.getAttribute("href"),
      ).toBe(icon.svg);
      expect(
        document.head
          .querySelector('link[rel="apple-touch-icon"]')
          ?.getAttribute("href"),
      ).toBe(icon.png);
      expect(meta("apple-mobile-web-app-title")?.content).toBe(icon.homeName);
      expect(document.title).toBe(icon.pageTitle);
      // Reset to the shipped links for the next run.
      document.head.querySelector('link[rel="icon"]')?.setAttribute("href", "/icons/2/shot.svg");
      document.head
        .querySelector('link[rel="apple-touch-icon"]')
        ?.setAttribute("href", "/icons/2/shot-180.png");
    }
  });

  it("takes the icon from the address until one is chosen here", () => {
    for (const icon of APP_ICONS) {
      run(null, false, `#${icon.id}`);
      expect(document.title).toBe(icon.pageTitle);
    }
    run(JSON.stringify({ appearance: "dark" }), false, "#lines");
    expect(document.title).toBe("Tracker");
    run(JSON.stringify({ appIcon: "shot" }), false, "#notebook");
    expect(document.title).toBe("T-Shot Tracker");
    run(null, false, "#main-content");
    expect(document.title).toBe("T-Shot Tracker");
  });

  it("follows the device when nothing is stored, or what is stored is broken", () => {
    expect(run(null, true)).toBe("dark");
    expect(run(null, false)).toBe("light");
    expect(run("{not json", true)).toBe("dark");
    expect(run(JSON.stringify({ appearance: "sepia" }), false)).toBe("light");
  });
});
