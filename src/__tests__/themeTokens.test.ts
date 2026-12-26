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


// A token may be a translucent wash (rgba), which is what a chip or pill is
// actually painted with: composite it over the surface it sits on.
function over(top: string, under: string): string {
  const m = top.match(/rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/);
  if (!m) return top;
  const [r, g, b, a] = [+m[1], +m[2], +m[3], +m[4]];
  const u = hexToRgb(under);
  return (
    "#" +
    [r, g, b]
      .map((c, i) => Math.round(c * a + u[i] * (1 - a)).toString(16).padStart(2, "0"))
      .join("")
  );
}
// What a backdrop filter turns a plain color into. Blurring one changes nothing.
function filtered(filter: string, color: string): string {
  let c = hexToRgb(color).map((v) => v / 255);
  for (const [, name, raw, percent] of filter.matchAll(/([a-z]+)\(([\d.]+)(%|px)?\)/g)) {
    const n = percent === "%" ? Number(raw) / 100 : Number(raw);
    if (name === "saturate") {
      const gray = 0.213 * c[0] + 0.715 * c[1] + 0.072 * c[2];
      c = c.map((v) => gray + (v - gray) * n);
    } else if (name === "contrast") c = c.map((v) => (v - 0.5) * n + 0.5);
    else if (name === "brightness") c = c.map((v) => v * n);
    else if (name !== "blur") throw new Error(`can't work out ${name}()`);
    c = c.map((v) => Math.min(1, Math.max(0, v)));
  }
  return "#" + c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}
// OKLab distance x100, the dataviz skill's "normal-vision" measure: under 15
// and two colors read as the same one even with full color vision.
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function deltaE(a: string, b: string): number {
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
// The declarations of the rule whose selector list names exactly `sel` and
// sets `prop` (the base rule, not a state).
function ruleWith(sel: string, prop: string): string {
  // `[^{}]` in the body, so a rule inside an @media block is found too.
  const hit = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(
    (m) =>
      m[1].split(",").some((x) => x.trim() === sel) &&
      new RegExp(`(^|[;\\s])${prop}\\s*:`).test(m[2]),
  );
  expect(hit, `${sel} { ${prop} }`).toBeTruthy();
  return hit![2];
}
const px = (decls: string, prop: string) =>
  Number(decls.match(new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([\\d.]+)px`))?.[1] ?? NaN);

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
        "--amount-none",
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

    // The line above "Since your previous shot" is what says the questions
    // below are about other days, so it has to be seen, not just drawn.
    it("draws a clear line above the since-previous questions (3:1)", () => {
      const rule = ruleWith(".prev-shot", "border-top");
      const [, width, token] =
        rule.match(/border-top:\s*([\d.]+)px solid var\((--[\w-]+)\)/) ?? [];
      expect(Number(width)).toBeGreaterThanOrEqual(2);
      for (const s of ["--bg", "--bg-card"]) {
        expect(
          contrast(hex(theme, token), hex(theme, s)),
          `${token} on ${s}`,
        ).toBeGreaterThanOrEqual(3);
      }
    });

    it("keeps the row that offers the app readable", () => {
      for (const [text, surface] of [
        ["--offer-title", "--offer"],
        ["--offer-title", "--offer-button"],
        ["--text", "--offer"],
      ]) {
        expect(
          contrast(hex(theme, text), hex(theme, surface)),
          `${text} on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    // Glass has no color of its own: it is whatever scrolls behind it, put
    // through the filter and tinted. So work out what each app color turns into
    // under the glass, the way a browser does, and hold the words to that.
    it("keeps words on glass readable over every color that scrolls behind it (4.5:1)", () => {
      const t = tokens(theme);
      const behind = Object.entries(t).filter(
        ([name, v]) => /^#[0-9a-f]{6}$/i.test(v) && !/^--(preview|glass)/.test(name),
      );
      expect(behind.length).toBeGreaterThan(40);
      const pieces = [
        { what: "a tab or time range", filter: "--glass-filter", fills: ["--glass"], ink: "--text" },
        { what: "the selected one", filter: "--glass-filter", fills: ["--glass", "--glass-selected"], ink: "--glass-on" },
        { what: "Save", filter: "--glass-save-filter", fills: ["--glass-save"], ink: "--glass-save-on" },
        { what: "a sheet's title", filter: "--glass-veil-filter", fills: ["--glass-veil"], ink: "--text" },
      ];
      for (const { what, filter, fills, ink } of pieces) {
        for (const [name, color] of behind) {
          let seen = filtered(t[filter], color);
          for (const fill of fills) seen = over(t[fill], seen);
          expect(
            contrast(hex(theme, ink), seen),
            `${what} over ${name}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it("lets the page show through the glass, Save most of all", () => {
      // Alec: see-through enough that Save can't be taken for the form's end.
      const t = tokens(theme);
      const tint = (name: string) => Number(t[name].match(/([\d.]+)\s*\)$/)?.[1]);
      for (const name of ["--glass", "--glass-save", "--glass-veil"])
        expect(tint(name), name).toBeLessThanOrEqual(0.5);
      const blur = (name: string) => Number(t[name].match(/blur\(([\d.]+)px\)/)?.[1]);
      expect(blur("--glass-save-filter")).toBeLessThan(blur("--glass-filter"));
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
        "--site-bled",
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

    it("shows the empty circle beside a schedule you haven't picked (WCAG 1.4.11, 3:1)", () => {
      const border = ruleWith(".cadence__row__mark", "border").match(/border:[^;]*var\((--[\w-]+)\)/)![1];
      const row = ruleWith(".cadence__row", "background").match(/background:[^;]*var\((--[\w-]+)\)/)![1];
      const t = tokens(theme);
      expect(contrast(t[border], over(t[row], t["--bg-card"]))).toBeGreaterThanOrEqual(3);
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

    it.each([
      ".first-shot-card",
      ".settings-section",
      ".trends__card",
      ".shot-list-item",
      ".dialog",
    ])("draws the pencil edge of %s in the outline color, round its own corners", (card) => {
      // The edge is a picture, so it can follow neither the color token nor the
      // card's radius by itself: drawn for other corners, the card's paper
      // sticks out past the line. Redraw with `npm run edges`.
      const token = (selector: string, prop: string) =>
        [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
          .filter((m) => m[1].split(",").some((sel) => sel.trim() === selector))
          .map((m) => m[2].match(new RegExp(`(?:^|[;\\s])${prop}:\\s*var\\((--[\\w-]+)\\)`))?.[1])
          .filter(Boolean)
          .at(-1);
      const radius = css.match(
        new RegExp(`${token(card, "border-radius")}:\\s*(\\d+)px`),
      )?.[1];
      expect(radius, `${card} radius`).toBeDefined();
      const edge = tokens(theme)[token(`${card}::before`, "border-image")!];
      expect(edge).toBe(`url("./edges/${theme}-${radius}.png")`);
      // Stretched along each side, never repeated. An iPhone can leave a bright
      // white line where one repeat meets the next, right across whatever is
      // inside the card: Alec saw it through the empty start date box. No
      // browser we can run here does it, so this checks for repeats instead.
      const drawn = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
        .filter((m) => m[1].split(",").some((sel) => sel.trim() === `${card}::before`))
        .flatMap((m) => m[2].match(/border-image[\w-]*:[^;]*/g) ?? []);
      expect(drawn).not.toHaveLength(0);
      for (const rule of drawn) expect(rule).toMatch(/ stretch$/);
      // Pixels, not an SVG: Safari draws an SVG again for every repeat of a
      // side, which made Trends about three times as slow to appear and to turn.
      const png = readFileSync(`${process.cwd()}/src/edges/${theme}-${radius}.png`);
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      const palette = png.indexOf("PLTE") + 4;
      expect(`#${png.subarray(palette, palette + 3).toString("hex")}`).toBe(
        hex(theme, "--border-control"),
      );
    });

    // Every "how much" question wears one scale, the app's teal, deeper as the
    // amount goes up, with gray for none (Alec, 2026-12-25). Read what each
    // level really paints: its class sets the tokens, the chip rules use them.
    const level = (n: number) => {
      const decls = ruleWith(`.amount--${n}`, "--amount-fill");
      const at = (prop: string) =>
        hex(theme, decls.match(new RegExp(`${prop}:\\s*var\\((--[\\w-]+)\\)`))![1]);
      return {
        fill: at("--amount-fill"),
        ink: at("--amount-ink"),
        edge: at("--amount-edge"),
        picked: at("--amount-picked"),
        pickedInk: at("--amount-picked-ink"),
      };
    };
    const levels = [0, 1, 2, 3];

    it("1: keeps every answer readable, picked or not (4.5:1)", () => {
      for (const n of levels) {
        const l = level(n);
        expect(contrast(l.ink, l.fill), `level ${n}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(l.pickedInk, l.picked), `level ${n} picked`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("1b: outlines every answer visibly, and the picked one in the text color (3:1)", () => {
      for (const surface of ["--bg-sheet", "--bg-card"]) {
        for (const n of levels) {
          expect(contrast(level(n).edge, hex(theme, surface)), `level ${n} on ${surface}`)
            .toBeGreaterThanOrEqual(3);
        }
      }
      for (const chip of [".pain-chip", ".prev-shot__chip"]) {
        expect(ruleWith(`${chip}--on`, "border-color")).toMatch(/border-color:\s*var\(--text\)/);
        expect(ruleWith(`${chip}--on`, "font-weight")).toMatch(/font-weight:\s*700/);
      }
    });

    it("1c: steps clearly deeper with every amount, away from the page", () => {
      const away = (c: string) => contrast(c, hex(theme, "--bg-card"));
      for (const state of ["fill", "picked"] as const) {
        const [, one, two, three] = levels.map((n) => level(n)[state]);
        expect(away(two)).toBeGreaterThan(away(one));
        expect(away(three)).toBeGreaterThan(away(two));
        expect(deltaE(one, two)).toBeGreaterThanOrEqual(7);
        expect(deltaE(two, three)).toBeGreaterThanOrEqual(7);
      }
      // Picking an answer changes it more than the next answer along does.
      for (const n of levels) {
        expect(deltaE(level(n).fill, level(n).picked), `picking level ${n}`).toBeGreaterThanOrEqual(15);
      }
    });

    it("1d: is one hue, the app's teal, with gray for none", () => {
      const hue = (c: string) => {
        const [, a, b] = oklab(c);
        return (Math.atan2(b, a) * 180) / Math.PI;
      };
      const chroma = (c: string) => 100 * Math.hypot(...oklab(c).slice(1));
      for (const n of [2, 3]) {
        for (const c of [level(n).fill, level(n).picked]) {
          const off = Math.abs(hue(c) - hue(hex(theme, "--accent")));
          expect(Math.min(off, 360 - off), c).toBeLessThan(20);
        }
      }
      expect(chroma(level(0).picked)).toBeLessThan(3);
    });

    it("2: outlines every unselected chip visibly, so it reads as a button (3:1)", () => {
      // They measured 1.12:1 against the sheet: the words were there, the
      // button was not. Read the color each chip's base rule draws its border in.
      for (const sel of [
        ".suggestion-chips .chip",
        ".off-days-row",
        ".cadence__day",
      ]) {
        const token = ruleWith(sel, "border").match(/border:[^;]*var\((--[\w-]+)\)/)?.[1];
        expect(token, `${sel} border token`).toBeTruthy();
        for (const surface of ["--bg-sheet", "--bg-card"]) {
          expect(
            contrast(hex(theme, token!), hex(theme, surface)),
            `${sel} outline on ${surface}`,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    });

    it("shows the X that closes a sheet, and its circle, resting, hovered and pressed", () => {
      // Alec asked if the X was clear enough (2026-12-25). The circle measured
      // 1.15:1 in light and 1.36:1 in dark, so it didn't look like a button.
      // He picked an X as dark as the title with the outline "Now" has.
      const t = tokens(theme);
      const sheet = hex(theme, "--bg-sheet");
      // Each state is the base rule with that state's own declarations on top.
      const painted = (state: string) => {
        const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
        const of = (sel: string) =>
          rules
            .filter((m) => m[1].split(",").some((x) => x.trim() === sel))
            .map((m) => m[2])
            .join(";");
        const decls = `${of(".sheet-close")};${state && of(`.sheet-close${state}`)}`;
        const last = (prop: string) =>
          [...decls.matchAll(new RegExp(`(?:^|[;\\s])${prop}:[^;]*var\\((--[\\w-]+)\\)`, "g"))].at(-1)?.[1];
        const token = {
          ink: last("color"),
          ring: last("border(?:-color)?"),
          fill: last("background"),
        };
        for (const [part, name] of Object.entries(token))
          expect(name, `${part} ${state}`).toBeTruthy();
        return {
          ink: hex(theme, token.ink!),
          ring: hex(theme, token.ring!),
          fill: over(t[token.fill!], sheet),
        };
      };
      for (const state of ["", ":hover", ":active"]) {
        const { ink, ring, fill } = painted(state);
        expect(contrast(ink, fill), `X ${state}`).toBeGreaterThanOrEqual(7);
        expect(contrast(ring, sheet), `circle on the sheet ${state}`).toBeGreaterThanOrEqual(3);
      }
      expect(painted("").ink, "as dark as the title").toBe(hex(theme, "--text"));
      for (const state of [":hover", ":active"])
        expect(painted(state), `${state} looks different`).not.toEqual(painted(""));
    });

    it("3: keeps colors that share a chart, or a screen, apart (dataviz)", () => {
      // The two bars in each shot site chart sit side by side.
      for (const [x, y] of [["--site-pain", "--site-bled"], ["--site-lump", "--site-sore"], ["--bleeding-bar", "--cramping-bar"],
        // In two charts, but both about bleeding, so a look must tell them apart.
        ["--bleeding-bar", "--site-bled"],
        // Under the timing dots, where gray means "not answered".
        ["--bleeding-bar", "--not-answered"]]) {
        expect(deltaE(hex(theme, x), hex(theme, y)), `${x} vs ${y}`).toBeGreaterThanOrEqual(15);
      }
      // Soreness was once violet like bleeding, on the same screen, meaning two things.
      const sore = hex(theme, "--site-sore");
      for (const other of ["--bleeding-bar", "--cramping-bar", "--site-pain", "--site-bled"]) {
        expect(deltaE(sore, hex(theme, other)), `--site-sore vs ${other}`).toBeGreaterThanOrEqual(15);
      }
    });

    it("draws shot site bars visibly on the shaded boxes they stand in (3:1)", () => {
      const t = tokens(theme);
      const box = ruleWith(".sitebars__place", "background").match(/background:\s*var\((--[\w-]+)\)/)![1];
      for (const m of ["--site-pain", "--site-bled", "--site-lump", "--site-sore"]) {
        expect(contrast(hex(theme, m), over(t[box], hex(theme, "--bg-card"))), m).toBeGreaterThanOrEqual(3);
      }
    });

    it("draws no bleeding in purple, which felt feminine to Alec (2026-12-25)", () => {
      const [, a, b] = oklab(hex(theme, "--bleeding-bar"));
      expect(b).toBeGreaterThan(0.02);
      expect(a).toBeGreaterThan(0);
    });

    it("draws the mood answers' day dots visibly: hollow gray fine days, orange off days (3:1)", () => {
      // Alec could not see the fine days in light mode (1.02:1 against the
      // row). Picked option C: fine days are hollow rings, off days are filled
      // in the orange that means "felt off" on Trends. Check both, on an
      // unpicked row (the subtle wash over the sheet) and a picked one.
      const t = tokens(theme);
      const rows = [
        over(t["--surface-subtle"], hex(theme, "--bg-sheet")),
        hex(theme, "--accent-soft"),
      ];
      const tokenIn = (decls: string, prop: string) =>
        decls.match(new RegExp(`${prop}:[^;]*var\\((--[\\w-]+)\\)`))?.[1];
      const states = (sel: string) =>
        [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
          .filter((m) => m[1].split(",").some((x) => x.trim() === sel))
          .map((m) => m[2]);

      for (const prefix of ["", ".off-days-row--on "]) {
        // Fine days: no fill, and a ring that stands out.
        for (const d of states(`${prefix}.off-days-row__strip i`)) {
          if (/background:/.test(d)) expect(d).toMatch(/background:\s*transparent/);
          const ring = tokenIn(d, "box-shadow");
          if (prefix === "") expect(ring, "fine-day ring").toBeTruthy();
          if (ring) for (const r of rows) expect(contrast(hex(theme, ring), r), `${prefix}ring`).toBeGreaterThanOrEqual(3);
        }
        // Off days: filled orange.
        for (const d of states(`${prefix}.off-days-row__strip i.is-off`)) {
          const fill = tokenIn(d, "background");
          expect(fill, `${prefix}off-day fill`).toBeTruthy();
          for (const r of rows) expect(contrast(hex(theme, fill!), r), `${prefix}off-day`).toBeGreaterThanOrEqual(3);
          expect(deltaE(hex(theme, fill!), hex(theme, "--felt-off")), "same orange as Trends").toBeLessThan(12);
        }
      }
      expect(states(".off-days-row__strip i.is-off").length).toBeGreaterThan(0);
      // And the unpicked answer's radio circle, which was as faint.
      const mark = tokenIn(ruleWith(".off-days-row__mark", "border"), "border");
      for (const r of rows) expect(contrast(hex(theme, mark!), r), "radio circle").toBeGreaterThanOrEqual(3);
    });
  });
});

describe("review fixes in the stylesheet", () => {
  it("4: sets Delete apart from Edit as a quiet text link", () => {
    // NN/g: keep a consequential action away from the frequent one beside it.
    // The confirm still follows; the browser pass measures the gap.
    const d = ruleWith(".shot-list-item__actions .secondary-button--danger", "margin-left");
    expect(d).toMatch(/margin-left:\s*auto/);
    expect(d).toMatch(/background:\s*none/);
    expect(d).toMatch(/border-color:\s*transparent/);
    expect(d).toMatch(/text-decoration:\s*underline/);
  });

  it("6: sizes Rename and Remove to Apple's 44pt", () => {
    expect(px(ruleWith(".secondary-button", "min-height"), "min-height")).toBeGreaterThanOrEqual(44);
    for (const button of [".manage-row__action", ".manage-row__remove"])
      expect(px(ruleWith(button, "min-width"), "min-width")).toBeGreaterThanOrEqual(44);
  });

  // Only the switch flips, not its row, so the switch has to be easy to hit.
  // Checked in a browser too: jsdom draws nothing, so it can't see a cut mark.
  it("lets today's picked diamond reach past the chart's edge instead of cutting its point off", () => {
    expect(ruleWith(".trends__svg", "overflow")).toMatch(/overflow:\s*visible/);
  });

  it("sizes the can't-save notice's buttons to Apple's 44pt", () => {
    for (const sel of [".storage-banner__go", ".storage-banner__alt"])
      expect(px(ruleWith(sel, "min-height"), "min-height"), sel).toBeGreaterThanOrEqual(44);
    for (const side of ["width", "height"])
      expect(px(ruleWith(".storage-banner__dismiss", side), side), side).toBeGreaterThanOrEqual(44);
  });

  it("gives the Settings switches a 44pt tap area", () => {
    const height = px(ruleWith(".opt-switch", "height"), "height");
    const reach = ruleWith(".opt-switch::before", "inset").match(/inset:\s*-(\d+)px 0/);
    // The inset counts from inside the 1px border.
    expect(height - 2 + 2 * Number(reach?.[1])).toBeGreaterThanOrEqual(44);
  });

  // High-contrast mode replaces every background with one color, which made
  // the knob vanish: on and off looked the same. The colors have to be the
  // system's own, or they are replaced too.
  it("still shows the switch's knob, and on from off, in high-contrast mode", () => {
    const block = css.match(/@media \(forced-colors: active\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    const bg = (sel: string) => {
      const rule = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === sel);
      return rule?.[2].match(/background:\s*(\w+);/)?.[1];
    };
    expect(bg(".opt-switch")).toBe("ButtonFace");
    expect(bg(".opt-switch::after")).toBe("ButtonText");
    expect(bg('.opt-switch[aria-checked="true"]')).toBe("Highlight");
    expect(bg('.opt-switch[aria-checked="true"]::after')).toBe("HighlightText");
  });

  it("leaves Rename and Remove the shared buttons' colors and text size", () => {
    // Rename once had its own outline, at 1.3:1, and its own smaller text.
    const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) =>
      /\.manage-row__(action|remove)/.test(sel),
    );
    expect(own.length).toBeGreaterThan(0);
    for (const [, sel, decls] of own)
      expect(decls, sel.trim()).not.toMatch(/(^|[\s;])(color|border|border-color|background|font-size)\s*:/);
  });

  // Found on a small phone, with large text and with a very long name.
  it("breaks a long name anywhere in the app instead of running off the screen", () => {
    expect(ruleWith("body", "overflow-wrap")).toMatch(/overflow-wrap:\s*(break-word|anywhere)/);
  });

  it("keeps a long name inside the filters and the log form's chips", () => {
    expect(ruleWith(".form-row > *", "max-width")).toMatch(/max-width:\s*100%/);
    const chip = ruleWith(".suggestion-chips .chip", "max-width");
    expect(chip).toMatch(/max-width:\s*100%/);
    expect(chip).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("moves Rename and Remove under a name that has no room beside them", () => {
    expect(ruleWith(".manage-row", "display")).toMatch(/flex-wrap:\s*wrap/);
    expect(ruleWith(".manage-row__actions", "flex")).toMatch(/flex:\s*\d+\s+0\s/);
  });

  it("moves Clear all under Filters when large text leaves no room beside it", () => {
    expect(ruleWith(".history__filter-bar", "display")).toMatch(/flex-wrap:\s*wrap/);
  });

  it("keeps How to download inside its row at large text sizes", () => {
    expect(ruleWith(".install-row__how", "flex")).toMatch(/max-width:\s*100%/);
  });
});

describe.each(THEMES)("a secondary button in %s mode", (theme) => {
  it("has an outline you can see on a card (WCAG 1.4.11, 3:1)", () => {
    const token = ruleWith(".secondary-button", "padding-inline").match(/border:[^;]*var\((--[\w-]+)\)/)?.[1];
    expect(token).toBeDefined();
    const t = tokens(theme);
    expect(contrast(t[token!], t["--bg-card"])).toBeGreaterThanOrEqual(3);
  });
});

// What is selected has to show at a glance: the old selected tab was a fill 1.1
// to 1 against its bar and nothing else, and a filter that was on changed only
// a character on its button. Both are now drawn: a pencil edge, a fill and
// bolder text.
describe.each(THEMES)("a selected tab and a filter that is on, in %s mode", (theme) => {
  const t = tokens(theme);
  const drawn = [
    ['.segments__tab[aria-selected="true"]', '.segments__tab[aria-selected="true"]::before'],
    [".secondary-button.filters-on", ".secondary-button.filters-on::before"],
  ] as const;
  const token = (decls: string, prop: string) => {
    const name = decls.match(new RegExp(`(?:^|[;\\s])${prop}:[^;]*var\\((--[\\w-]+)\\)`))?.[1];
    expect(name, `${prop} in ${decls}`).toBeDefined();
    return t[name!];
  };

  it.each(drawn)("%s has an edge you can see on the page (WCAG 1.4.11, 3:1)", (_, edge) => {
    const decls = ruleWith(edge, "border");
    expect(contrast(token(decls, "border"), t["--bg"])).toBeGreaterThanOrEqual(3);
    // And against its own fill, or the drawn line sinks into it.
    expect(contrast(token(decls, "border"), token(decls, "background"))).toBeGreaterThanOrEqual(3);
    // Drawn by hand like the box around it, never a neat outline inside it.
    expect(decls).toMatch(/filter:\s*url\(#rough\)/);
  });

  it.each(drawn)("%s keeps its words readable and bolder than the rest", (own, edge) => {
    const fill = token(ruleWith(edge, "background"), "background");
    const decls = ruleWith(own, "color");
    expect(contrast(token(decls, "color"), fill)).toBeGreaterThanOrEqual(4.5);
    expect(Number(decls.match(/font-weight:\s*(\d+)/)?.[1])).toBeGreaterThanOrEqual(600);
  });

  // The drawn fill covers the button's own hover and press colors, so without
  // these a tap showed nothing at all with reduced motion on.
  it.each([":hover", ":active"])("still answers %s, on the edge that is on screen", (state) => {
    const rest = ruleWith(".secondary-button.filters-on::before", "border");
    const pressed = ruleWith(`.secondary-button.filters-on${state}::before`, "border-color");
    const edge = token(pressed, "border-color");
    expect(edge).not.toBe(token(rest, "border"));
    expect(contrast(edge, t["--bg"])).toBeGreaterThanOrEqual(3);
  });

  it("shows the number of filters in a circle you can see", () => {
    const decls = ruleWith(".filter-count::before", "border");
    const fill = token(decls, "background");
    expect(contrast(token(decls, "border"), fill)).toBeGreaterThanOrEqual(3);
    const number = token(ruleWith(".filter-count", "color"), "color");
    expect(contrast(number, fill)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("tabs answer a tap at once (2026-12-24)", () => {
  const css = readFileSync(`${process.cwd()}/src/styles.css`, "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const declarations = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter((m) => m[1].split(",").some((s) => s.trim() === selector))
      .map((m) => m[2].replace(/\s+/g, " ").trim())
      .join(" ");

  it.each([
    [".tab", '.tab[aria-current="page"]', ".tab:active"],
    [".tab", '.tab[aria-current="page"]', ".tab[data-held]"],
    [".segments__tab", '.segments__tab[aria-selected="true"]', ".segments__tab:active"],
    [".segments__tab", '.segments__tab[aria-selected="true"]', ".segments__tab[data-held]"],
    [
      ".segments__tab",
      '.segments__tab[aria-selected="true"]::before',
      ".segments__tab:active::before",
    ],
    [
      ".segments__tab",
      '.segments__tab[aria-selected="true"]::before',
      ".segments__tab[data-held]::before",
    ],
  ])("%s: %s looks the same as %s, with no fade or gray flash", (tab, selected, pressed) => {
    expect(declarations(selected)).not.toBe("");
    expect(declarations(pressed)).toBe(declarations(selected));
    expect(declarations(tab)).not.toMatch(/transition/);
    expect(declarations(tab)).toMatch(/-webkit-tap-highlight-color: transparent/);
  });

  it("keeps text the same size when an iPhone is turned", () => {
    expect(declarations(":root") + declarations("html")).toMatch(
      /-webkit-text-size-adjust: 100%/,
    );
  });
});
