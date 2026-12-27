// Opens and closes the log form on a phone, stops it partway, and fails if the
// page above it has changed at all, or has moved once the form is gone.
// Run through scripts/smoke-pages.mjs (npm run smoke).
//
// The page used to darken behind the form as it slid up, which drew a line
// across the screen where the dark met the form (seen on an iPhone, 2026-12-25).
//
// An iPhone also fills the strip behind its clock with the background color of
// whatever is pinned at the top of the screen. It reads the color the CSS asks
// for, so it went fully dark at once and stayed dark while the form was open.
// No browser here has that strip, so this checks the color it would read.

import { chromium } from "playwright";

const TIMEOUT = 15_000;
const PHONE = { width: 390, height: 844 };

/** Starts opening or closing the form, and stops it `at` ms in. */
async function stopPartway({ button, at }) {
  // Closing takes the form away on a timer, which would beat the picture.
  window.setTimeout = () => 0;
  const el = [...document.querySelectorAll("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent).trim() === button,
  );
  el.click();
  const moving = () =>
    document
      .getAnimations()
      .filter((a) => a.effect.target.closest?.('[role="dialog"]'));
  const sheet = () => document.querySelector(".dialog--sheet");
  for (let i = 0; i < 60; i++) {
    await new Promise(requestAnimationFrame);
    if (moving().some((a) => a.effect.target === sheet())) break;
  }
  for (const a of moving()) {
    a.pause();
    a.currentTime = at;
  }
  return sheet().getBoundingClientRect().top;
}

/** The background colors an iPhone could read for the strip behind its clock. */
function colorsAtTop() {
  const colors = [];
  // An iPhone still sees the form on its way out, when it takes no taps.
  document.querySelector('[role="dialog"]').style.pointerEvents = "auto";
  let el = document.elementFromPoint(innerWidth / 2, 4);
  for (; el && el !== document.body; el = el.parentElement) {
    const { backgroundColor, position } = getComputedStyle(el);
    if (!/, 0\)$/.test(backgroundColor)) colors.push(backgroundColor);
    if (position === "fixed") break;
  }
  return colors;
}

export async function checkSheet(browser, url) {
  const all = await Promise.all(
    ["light", "dark"].map((theme) =>
      checkTheme(browser, url, theme).catch((e) => [
        `log form sliding (${theme}): ${String(e.message ?? e).split("\n")[0]}`,
      ]),
    ),
  );
  return all.flat();
}

async function checkTheme(browser, url, colorScheme) {
  const problems = [];
  const context = await browser.newContext({
    viewport: PHONE,
    colorScheme,
    reducedMotion: "no-preference",
  });

  const open = async () => {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    await page
      .getByRole("button", { name: "Log a shot" })
      .waitFor({ timeout: TIMEOUT });
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  const say = (when, what) =>
    problems.push(`log form ${when} (${colorScheme}): ${what}`);

  const before = await open();
  const paper = await before.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
  const checkStrip = async (page, when) => {
    const colors = await page.evaluate(colorsAtTop);
    const other = colors.filter((c) => c !== paper);
    if (other.length)
      say(when, `the strip behind an iPhone's clock would turn ${other}`);
    return colors;
  };
  const checkAbove = async (page, when, top) => {
    if (top < 40 || top > PHONE.height - 40) {
      say(when, `stopped at ${Math.round(top)}px, so this checks nothing`);
      return;
    }
    const clip = { x: 0, y: 0, width: PHONE.width, height: Math.floor(top) - 1 };
    const [was, is] = [
      await before.screenshot({ clip }),
      await page.screenshot({ clip }),
    ];
    if (!was.equals(is)) say(when, "the page above it changed");
  };

  for (const at of [20, 60]) {
    const page = await open();
    const top = await page.evaluate(stopPartway, { button: "+ Log a shot", at });
    await checkAbove(page, "opening", top);
    await checkStrip(page, "opening");
    await page.close();
  }

  const page = await open();
  // Pressed where it is, as a finger would: Playwright's own click can scroll the
  // page first.
  const press = async () => {
    const spot = await page
      .getByRole("button", { name: "Log a shot" })
      .boundingBox();
    await page.mouse.click(spot.x + spot.width / 2, spot.y + 5);
  };
  // Closing gives focus back to the button. It used to nudge the page up too, to
  // bring that button clear of the tab bar.
  const scrolled = () => page.evaluate(() => window.scrollY);
  const at = await scrolled();
  await press();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: TIMEOUT });
  await page.waitForFunction(() => document.activeElement !== document.body);
  if ((await scrolled()) !== at)
    say("closed", `the page moved ${(await scrolled()) - at}px`);

  await press();
  await page.waitForTimeout(600);
  // Once it is up, the form itself is what is there to read.
  if (!(await checkStrip(page, "open")).length)
    say("open", "found no color at the top, so this checks nothing");
  const top = await page.evaluate(stopPartway, { button: "Close", at: 180 });
  await checkAbove(page, "closing", top);
  await checkStrip(page, "closing");

  await context.close();
  return problems;
}

// On its own, against a running copy: node scripts/smoke-sheet.mjs <url>
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const browser = await chromium.launch();
  const problems = await checkSheet(browser, process.argv[2]);
  await browser.close();
  console.log(problems.length ? problems.join("\n") : "Log form slide check passed");
  process.exitCode = problems.length ? 1 : 0;
}
