// Types in every text box that opens over the page, with a phone keyboard up,
// and fails if the form ever leaves the part of the screen you can see.
// Run through scripts/smoke-pages.mjs (npm run smoke).
//
// An iPhone does two things when its keyboard opens: it covers the bottom of
// the page without making the page shorter, and it slides everything up to show
// the box you tapped, things pinned to the screen included. The log form
// followed the first and not the second, so it sat too high: its title and ✕
// off the top, and a gap above the keyboard (seen on an iPhone, 2026-12-25).
//
// No desktop browser has that keyboard, so what an iPhone reports about it
// (`visualViewport`) is set by hand here. Everything measured is real.

import { chromium, devices } from "playwright";

const PREFIX = "hrt-shot-tracker:v1:";
const TIMEOUT = 15_000;

/** Screen sizes, and how much of each stays visible above the keyboard. */
const SCREENS = [
  { name: "iPhone", width: 390, height: 844, above: 461, clock: 47, bar: 34 },
  { name: "small iPhone", width: 320, height: 568, above: 270, clock: 20, bar: 0 },
  { name: "iPhone on its side", width: 844, height: 390, above: 190, clock: 0, bar: 21 },
  { name: "iPad", width: 820, height: 1180, above: 760, clock: 24, bar: 20 },
];

const shot = (id, date) => ({
  id,
  date,
  doseMg: 72,
  injectionSite: "stomach",
  injectionPosition: "left",
  testosteroneType: "cypionate",
  carrierOil: "grapeseed oil",
});

/** Lets the test open the keyboard and slide the page, as an iPhone would. */
function fakeKeyboard() {
  const vv = window.visualViewport;
  const now = { height: null, offsetTop: 0 };
  Object.defineProperty(vv, "height", { get: () => now.height ?? window.innerHeight });
  Object.defineProperty(vv, "offsetTop", { get: () => now.offsetTop });
  window.setVisible = (height, offsetTop) => {
    const resized = now.height !== height;
    const slid = now.offsetTop !== offsetTop;
    Object.assign(now, { height, offsetTop });
    if (resized) vv.dispatchEvent(new Event("resize"));
    if (slid) vv.dispatchEvent(new Event("scroll"));
  };
}

/** Everything wrong with where the open form is, measured against what can be
 *  seen. `enough` is how much of the box being typed in has to show. */
function outOfPlace({ sheet, phone, enough }) {
  const wrong = [];
  const { height, offsetTop: top } = window.visualViewport;
  const bottom = top + height;
  const overlay = [...document.querySelectorAll('[role="dialog"]')].at(-1);
  const box = overlay.firstElementChild.getBoundingClientRect();
  const px = (n) => `${Math.round(n)}px`;
  if (box.top < top - 1 && !(overlay.scrollTop >= top - box.top - 1)) wrong.push(`starts ${px(top - box.top)} above the screen`);
  // A pop-up taller than the space there is may run past it if it scrolls there.
  const past = overlay.scrollHeight - overlay.scrollTop - overlay.clientHeight;
  const scrolls = !sheet && past >= box.bottom - bottom - 1;
  if (box.bottom > bottom + 1 && !scrolls)
    wrong.push(`runs ${px(box.bottom - bottom)} under the keyboard`);
  if (sheet && phone) {
    if (box.top > top + 1) wrong.push(`leaves a ${px(box.top - top)} gap at the top`);
    if (box.bottom < bottom - 1)
      wrong.push(`leaves a ${px(bottom - box.bottom)} gap above the keyboard`);
  }

  const visible = (el, name, whole = true) => {
    const r = el.getBoundingClientRect();
    if (whole && (r.top < top - 1 || r.bottom > bottom + 1)) {
      wrong.push(`${name} is off the screen`);
      return;
    }
    const y = Math.min(Math.max((r.top + r.bottom) / 2, top + 1), bottom - 1);
    const hit = document.elementFromPoint((r.left + r.right) / 2, y);
    if (!hit || !(el === hit || el.contains(hit)))
      wrong.push(`${name} is covered by something else`);
  };
  if (sheet) {
    visible(overlay.querySelector(".shot-form__close"), "the ✕");
    const save = overlay.querySelector(".shot-form__save");
    visible(save, "Save");
    const spare = box.bottom - save.getBoundingClientRect().bottom;
    if (height < window.innerHeight && phone && spare > 16)
      wrong.push(`${px(spare)} of empty space under Save`);
  }

  const field = document.activeElement;
  if (!field.matches("input, textarea")) return [...wrong, "nothing is being typed in"];
  const scroller = overlay.querySelector(".shot-form__scroll");
  if (scroller) {
    const room = scroller.getBoundingClientRect();
    const f = field.getBoundingClientRect();
    const seen = Math.min(f.bottom, room.bottom) - Math.max(f.top, room.top);
    if (seen < Math.min(f.height, room.height, enough) - 1)
      wrong.push(
        `the box being typed in is hidden inside the form (${px(seen)} of ${px(f.height)}, room ${px(room.height)})`,
      );
  } else {
    visible(field, "the box being typed in");
  }
  return wrong;
}

export async function checkTyping(browser, url) {
  const problems = [];
  for (const screen of SCREENS) {
    try {
      problems.push(...(await typeEverywhere(browser, url, screen)));
    } catch (e) {
      problems.push(`typing (${screen.name}): ${String(e.message ?? e).split("\n")[0]}`);
    }
  }
  return problems;
}

async function typeEverywhere(browser, url, screen) {
  const problems = new Set();
  const { width, height, above } = screen;
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    viewport: { width, height },
    defaultBrowserType: undefined,
    reducedMotion: "reduce",
  });
  await context.addInitScript(
    ([key, shots]) => localStorage.setItem(key, shots),
    [
      `${PREFIX}shots`,
      JSON.stringify([shot("a", "2026-01-07"), shot("b", "2026-01-14")]),
    ],
  );
  await context.addInitScript(fakeKeyboard);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: screen.clock, bottom: screen.bar },
  });
  await page.goto(url, { waitUntil: "load" });

  const visible = (h, top) => page.evaluate(([a, b]) => window.setVisible(a, b), [h, top]);
  const look = async (where, sheet, enough = 1000) => {
    // Matches the width where the form fills the screen (styles.css).
    const wrong = await page.evaluate(outOfPlace, {
      sheet,
      phone: width <= 560,
      enough,
    });
    for (const w of wrong) problems.add(`typing (${screen.name}), ${where}: ${w}`);
  };
  // Not slid at all, a little (as in the report), and as far as it goes.
  const slides = [0, 67, height - above];

  /** Tap each text box, open the keyboard, and type, sliding between keys. */
  const typeIn = async (what, sheet) => {
    const dialog = page.getByRole("dialog");
    const boxes = dialog.locator(
      'textarea, input:not([type="radio"]):not([type="checkbox"])',
    );
    const count = await boxes.count();
    if (count === 0) problems.add(`typing (${screen.name}): no text boxes in ${what}`);
    for (let i = 0; i < count; i++) {
      const field = boxes.nth(i);
      const name = await field.evaluate(
        (el) => el.labels?.[0]?.textContent.trim() || el.id || el.type,
      );
      const typed = await field.evaluate((el) =>
        /^(date|time)$/.test(el.type) ? [] : el.type === "number" || el.inputMode === "decimal" ? ["1", "2"] : ["l", "e", "f"],
      );
      for (const slide of slides) {
        await visible(height, 0);
        await field.focus();
        await visible(above, slide);
        await look(`${what}, ${name}`, sheet);
        for (const key of typed) {
          await page.keyboard.press(key);
          await look(`${what}, ${name}`, sheet);
        }
        // The phone slides further while the keyboard stays up.
        await visible(above, Math.floor(slide / 2));
        await look(`${what}, ${name}`, sheet);
      }
      // On to the next box with the keyboard still up.
      if (i + 1 < count) {
        await boxes.nth(i + 1).focus();
        // The browser does this scroll, and may leave the edge of Notes out.
        await look(`${what}, moving on from ${name}`, sheet, 44);
      }
    }
    // Keyboard away: back to the whole screen.
    await visible(height, 0);
    await look(`${what}, after the keyboard closes`, sheet);
  };

  await page.getByRole("button", { name: "Log a shot" }).click({ timeout: TIMEOUT });
  await page.getByLabel("Notes").waitFor({ timeout: TIMEOUT });
  await page.waitForTimeout(400); // the form sliding in
  await typeIn("Log a shot", true);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: TIMEOUT });

  // The small pop-up with a text box, in Settings.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: /^Rename/ }).first().click({ timeout: TIMEOUT });
  await page.getByRole("dialog").waitFor({ timeout: TIMEOUT });
  await typeIn("Rename", false);

  await context.close();
  return [...problems];
}

// On its own, against a running copy: node scripts/smoke-typing.mjs <url>
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const browser = await chromium.launch();
  const problems = await checkTyping(browser, process.argv[2]);
  await browser.close();
  console.log(problems.length ? problems.join("\n") : "Typing check passed");
  process.exitCode = problems.length ? 1 : 0;
}
