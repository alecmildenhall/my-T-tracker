// src/__tests__/themeTokens.test.ts
//
// Light and dark mode work only if EVERY color in the stylesheet comes from a
// theme token. One color typed straight into a rule is right in one mode and
// wrong in the other, and nothing on screen says which rule it was. So these
// guards read the real stylesheet and check the outcome each rule exists for:
// no stray colors, the same tokens in both themes, and readable contrast.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const raw = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");
const css = raw.replace(/\/\*[\s\S]*?\*\//g, "");

const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

const blockRe = (theme: Theme) =>
  new RegExp(`:root\\[data-theme="?${theme}"?\\]\\s*\\{([^}]*)\\}`, "g");

function tokens(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(blockRe(theme))) {
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      out[d[1]] = d[2].trim();
    }
  }
  return out;
}

const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab|lch)\(/g;

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe("theme tokens", () => {
  it("types no color anywhere outside the two theme blocks", () => {
    const outside = css.replace(blockRe("light"), "").replace(blockRe("dark"), "");
    const stray = [...outside.matchAll(COLOR_LITERAL)].map((m) => {
      const line = outside.slice(0, m.index).split("\n").length;
      return `${m[0]} (stylesheet without comments, line ${line})`;
    });
    expect(stray).toEqual([]);
  });

  it("defines the same tokens in light and dark", () => {
    const light = Object.keys(tokens("light")).sort();
    const dark = Object.keys(tokens("dark")).sort();
    expect(light.length).toBeGreaterThan(20);
    expect(light).toEqual(dark);
  });

  it("uses only tokens that a theme defines", () => {
    // Plus the few the app sets at run time (the sheet's height, a chart
    // bar's size), which live in the components rather than the stylesheet.
    const setInCode = execSync(
      `grep -rhoE '"--[a-z-]+"' src --include=*.ts --include=*.tsx --exclude-dir=__tests__`,
      { cwd: process.cwd(), encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean)
      .map((v) => v.replaceAll('"', ""));
    const defined = new Set([
      ...Object.keys(tokens("light")),
      ...[...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]),
      ...setInCode,
    ]);
    const used = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
    const missing = [...used].filter((t) => !defined.has(t));
    expect(missing).toEqual([]);
  });

  it("paints the canvas from the theme, and tells the browser which theme it is", () => {
    // The canvas is what an overscroll bounce shows; color-scheme is what
    // paints the browser's own surfaces (scrollbars, date pickers).
    const html = /(^|\})\s*html\s*\{([^}]*)\}/.exec(css)?.[2] ?? "";
    expect(html).toMatch(/background-color:\s*var\(--bg\)/);
    for (const theme of THEMES) {
      const block = [...css.matchAll(blockRe(theme))].map((m) => m[1]).join("");
      expect(block).toMatch(new RegExp(`color-scheme:\\s*${theme}`));
    }
  });

  // Every color a token holds must be a plain hex, so the contrast below is
  // computed rather than assumed.
  const hex = (theme: Theme, name: string) => {
    const v = tokens(theme)[name];
    expect(v, `${name} in ${theme}`).toMatch(/^#[0-9a-fA-F]{6}$/);
    return v;
  };

  describe.each(THEMES)("%s theme contrast", (theme) => {
    const surfaces = ["--bg", "--bg-card", "--bg-field"];

    it("keeps text readable on every surface (WCAG 1.4.3, 4.5:1)", () => {
      const texts = [
        "--text",
        "--text-muted",
        "--accent",
        "--danger",
        "--success",
        "--pain-none",
        "--pain-mild",
        "--pain-moderate",
        "--pain-severe",
      ];
      for (const t of texts) {
        for (const s of surfaces) {
          expect(
            contrast(hex(theme, t), hex(theme, s)),
            `${t} on ${s}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it("keeps text on the primary button readable", () => {
      expect(
        contrast(hex(theme, "--on-accent"), hex(theme, "--accent")),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(hex(theme, "--on-success"), hex(theme, "--success")),
      ).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps control outlines and chart marks visible (WCAG 1.4.11, 3:1)", () => {
      const marks = [
        "--border-control",
        "--chart-fine",
        "--felt-off",
        "--not-answered",
        "--bleeding-bar",
        "--cramping-bar",
        "--site-pain",
        "--site-lump",
        "--site-sore",
      ];
      for (const t of marks) {
        for (const s of ["--bg", "--bg-card"]) {
          expect(
            contrast(hex(theme, t), hex(theme, s)),
            `${t} on ${s}`,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    });

    it("draws the Trends / History segments with the cards' pencil edge, visibly (3:1)", () => {
      // Alec found the outline too faint, then asked for the same hand-drawn
      // edge the cards have. Find the rule that paints .segments::before and
      // check it is the rough pencil line, in a color that stands out from
      // what is inside it and the page around it.
      const fill = css.match(/\n\.segments\s*\{[^}]*background:\s*var\((--[\w-]+)\)/);
      expect(fill, ".segments background").not.toBeNull();
      const edge = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((m) =>
        m[1].split(",").some((sel) => sel.trim() === ".segments::before"),
      );
      expect(edge, ".segments::before rule").toBeTruthy();
      expect(edge![2]).toMatch(/filter:\s*url\(#rough\)/);
      const border = edge![2].match(/border:[^;]*var\((--[\w-]+)\)/);
      expect(border, "edge border token").not.toBeNull();
      for (const s of [fill![1], "--bg", "--bg-card"]) {
        expect(
          contrast(hex(theme, border![1]), hex(theme, s)),
          `segments edge on ${s}`,
        ).toBeGreaterThanOrEqual(3);
      }
    });

    it("tells Moderate from Severe pain apart at a glance", () => {
      // Alec found them identical in light mode in the prototype. Luminance
      // alone cannot carry it (both must be dark enough for text), so the hues
      // must differ: check they are not near neighbours in RGB.
      const [a, b] = [hex(theme, "--pain-moderate"), hex(theme, "--pain-severe")]
        .map(hexToRgb);
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      expect(dist).toBeGreaterThan(90);
    });
  });
});
