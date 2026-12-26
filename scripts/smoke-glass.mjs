// Checks the see-through bars in a real browser: the page shows through them,
// everything passes under them, and nothing is left stuck behind them.
// Run through scripts/smoke-pages.mjs (npm run smoke).
//
// Whether the words on them stay readable is worked out in themeTokens.test.ts.

import { chromium } from "playwright";

const TIMEOUT = 15_000;
const PREFIX = "hrt-shot-tracker:v1:";
const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
];

/** Weekly shots up to today, enough of them for the time range to show, each with something for every chart to draw. */
function history() {
  const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  return Array.from({ length: 20 }, (_, i) => ({
    id: `g${i}`,
    date: day(7 * i),
    plannedFor: day(7 * i + (i % 3)),
    doseMg: 50 + i,
    injectionSite: "thigh",
    injectionSitePosition: i % 2 ? "left" : "right",
    pain: "moderate",
    offDays: "none",
  }));
}

/** Is this what a tap in the middle of each of these would land on? */
const onTop = (all) =>
  all.every((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return el === hit || el.contains(hit);
  });

export async function checkGlass(browser, url) {
  const all = await Promise.all(
    SIZES.map((size) =>
      checkSize(browser, url, size).catch((e) => [
        `glass (${size.width} wide): ${String(e.message ?? e).split("\n")[0]}`,
      ]),
    ),
  );
  return all.flat();
}

async function checkSize(browser, url, viewport) {
  const problems = [];
  const say = (what) => problems.push(`glass (${viewport.width} wide): ${what}`);
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  await context.addInitScript(
    ([prefix, shots]) => {
      localStorage.setItem(`${prefix}shots`, shots);
      localStorage.setItem(
        `${prefix}profile`,
        JSON.stringify({ firstRunDone: true, scheduleMode: "rolling", intervalDays: 7 }),
      );
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (...of) {
        if (window.storageFull) throw new Error("full");
        setItem.apply(this, of);
      };
    },
    [PREFIX, JSON.stringify(history())],
  );
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "load" });
  await page.getByRole("button", { name: "Log a shot" }).waitFor({ timeout: TIMEOUT });

  /** Paints what is behind `bar` black and then white, and sees if it shows. */
  const seeThrough = async (bar, behind) => {
    const { x, y, width, height } = await page.locator(bar).first().boundingBox();
    const clip = { x: x + width / 2 - 3, y: y + 3, width: 6, height: Math.min(6, height) };
    const paint = async (color) => {
      const style = await page.addStyleTag({
        content: `${behind} { position: relative } ${behind}::after { content: ""; position: absolute; inset: 0; height: 9999px; background: ${color} }`,
      });
      const shot = await page.screenshot({ clip });
      await style.evaluate((el) => el.remove());
      return shot;
    };
    return !(await paint("#000")).equals(await paint("#fff"));
  };
  const solidWhenAsked = async (bar, behind) => {
    if (!(await seeThrough(bar, behind))) say(`nothing shows through ${bar}`);
    const cdp = await context.newCDPSession(page);
    const ask = (value) =>
      cdp.send("Emulation.setEmulatedMedia", {
        features: [
          { name: "prefers-reduced-transparency", value },
          { name: "prefers-reduced-motion", value: "reduce" },
        ],
      });
    await ask("reduce");
    if (await seeThrough(bar, behind))
      say(`${bar} is still see-through for someone who asked for less of that`);
    await ask("no-preference");
    await cdp.detach();
  };

  await solidWhenAsked(".tabbar", ".app-root");

  // Trends: only the time range floats. The switch above it scrolls away.
  await page.locator(".tab", { hasText: "Trends" }).click();
  const slider = page.getByRole("slider").first();
  await slider.waitFor({ timeout: TIMEOUT });
  await slider.scrollIntoViewIfNeeded();
  const plot = await slider.boundingBox();
  await page.mouse.click(plot.x + plot.width * 0.2, plot.y + plot.height / 2);
  const note = page.locator("button.pin").first();
  await note.waitFor({ timeout: TIMEOUT });
  const ranges = page.locator(".trends__range");
  // The note picked on a chart, scrolled to right behind the buttons.
  const overlaps = await page.evaluate(() => {
    const at = (sel) => document.querySelector(sel).getBoundingClientRect();
    scrollBy(0, at("button.pin").top - 12);
    const [note, range] = [at("button.pin"), at(".trends__range")];
    return note.top < range.bottom && note.bottom > range.top && note.left < range.right;
  });
  if (!overlaps) say("the chart note isn't behind the time range, so this checks nothing");
  if (!(await ranges.evaluateAll(onTop))) say("a chart note covers the time range buttons");
  await solidWhenAsked(".trends__range", ".trends");
  const segments = await page.locator(".segments").first().boundingBox();
  if (segments.y + segments.height > 0) say("the Trends / History switch follows the page");
  // The gaps around the buttons are the page's, not an invisible strip's.
  const gap = await ranges.last().evaluate((el) => {
    const { right, top, bottom } = el.getBoundingClientRect();
    return document.elementFromPoint(right + 20, (top + bottom) / 2).className;
  });
  if (String(gap).includes("trends__ranges")) say("an invisible strip beside the time range takes taps");

  // The log form: everything in it can be scrolled clear of Save and the title.
  await page.locator(".tab", { hasText: "Home" }).click();
  await page.getByRole("button", { name: "Log a shot" }).click();
  await page.getByLabel("Notes").waitFor({ timeout: TIMEOUT });
  await page.waitForTimeout(100);
  await page.getByLabel("Dose").first().fill("50");
  const clear = async (when) => {
    const wrong = await page.evaluate(() => {
      const area = document.querySelector(".shot-form__scroll");
      const at = (el) => el.getBoundingClientRect();
      const bar = (end) => at(document.querySelector(`.shot-form__bar--${end}`));
      const out = [];
      area.scrollTop = 0;
      if (at(area.firstElementChild).top < bar("top").bottom) out.push("the first line is under the title");
      area.scrollTop = area.scrollHeight;
      if (at(area.lastElementChild).bottom > bar("bottom").top) out.push("the last line is behind Save");
      return out;
    });
    for (const w of wrong) say(`${w} ${when}`);
    // Going to each box by keyboard has to bring it out from behind the bars.
    const boxes = page.locator('.shot-form__scroll :is(input:not([type="radio"], [type="checkbox"]), textarea)');
    const backwards = (await boxes.all()).reverse();
    for (const box of [...(await boxes.all()), ...backwards]) {
      await box.focus();
      const hidden = await box.evaluate((el) => {
        const at = el.getBoundingClientRect();
        const bar = (end) => document.querySelector(`.shot-form__bar--${end}`).getBoundingClientRect();
        const room = bar("bottom").top - bar("top").bottom;
        const seen = Math.min(at.bottom, bar("bottom").top) - Math.max(at.top, bar("top").bottom);
        return seen < Math.min(at.height, room) - 1 && (el.labels?.[0]?.textContent || el.type);
      });
      if (hidden) say(`${hidden} is behind a bar ${when}`);
    }
  };
  await clear("in the log form");
  await page.evaluate(() => (document.querySelector(".shot-form__scroll").scrollTop = 150));
  await solidWhenAsked(".shot-form__save", ".shot-form__scroll > :first-child");
  await solidWhenAsked(".shot-form__bar--top", ".shot-form__scroll > :first-child");

  // The message for a failed save makes the bottom bar much taller.
  await page.evaluate(() => (window.storageFull = true));
  await page.getByRole("button", { name: "Save shot" }).click();
  await page.locator(".shot-form__save-error").waitFor({ timeout: TIMEOUT });
  await page.waitForTimeout(100);
  await clear("after a failed save");
  await page.evaluate(() => (window.storageFull = false));

  // On its way out, a sheet takes no more taps, its buttons included.
  const live = await page.evaluate(() => {
    const save = document.querySelector(".shot-form__save");
    const { left, right, top, bottom } = save.getBoundingClientRect();
    document.querySelector(".sheet-close").click();
    return new Promise((done) =>
      requestAnimationFrame(() => {
        const closing = document.querySelector(".dialog-overlay--sheet.is-closing");
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        done(closing ? closing.contains(hit) && "Save can be pressed while the form closes" : "the form wasn't closing, so this checks nothing");
      }),
    );
  });
  if (live) say(live);

  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  if (wide) say("the page scrolls sideways");
  await context.close();
  return problems;
}

// On its own, against a running copy: node scripts/smoke-glass.mjs <url>
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const browser = await chromium.launch();
  const problems = await checkGlass(browser, process.argv[2]);
  await browser.close();
  console.log(problems.length ? problems.join("\n") : "Glass check passed");
  process.exitCode = problems.length ? 1 : 0;
}
