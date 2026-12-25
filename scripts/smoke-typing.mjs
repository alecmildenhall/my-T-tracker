// Types in every text box in the app with a phone keyboard up, and fails if a
// form ever leaves the part of the screen you can see, or anything pinned to the
// screen is left floating in it with a gap underneath.
// Run through scripts/smoke-pages.mjs (npm run smoke).
//
// A phone does two things when its keyboard opens: it covers the bottom of the
// page without making the page shorter, and it slides everything up to show the
// box you tapped, things pinned to the screen included. The log form followed
// the first and not the second, so it sat too high: its title and ✕ off the top,
// and a gap above the keyboard (seen on an iPhone, 2026-12-25). Chrome on Android
// has done the same since version 108:
// https://developer.chrome.com/blog/viewport-resize-behavior
//
// No desktop browser has that keyboard, so what a phone reports about it
// (`visualViewport`) is set by hand here. Everything measured is real. Some
// Android browsers shrink the page instead, which is done here for real.

import { chromium, devices } from "playwright";

const PREFIX = "hrt-shot-tracker:v1:";
const TIMEOUT = 15_000;

/** Screen sizes, and how much of each stays visible above the keyboard. */
const SCREENS = [
  { name: "iPhone", width: 390, height: 844, above: 461, clock: 47, bar: 34 },
  { name: "small iPhone", slideFirst: true, width: 320, height: 568, above: 270, clock: 20, bar: 0 },
  { name: "iPhone on its side", width: 844, height: 390, above: 190, clock: 0, bar: 21 },
  { name: "iPad", width: 820, height: 1180, above: 760, clock: 24, bar: 20 },
  { name: "Android", device: "Pixel 7", slideFirst: true, width: 412, height: 915, above: 540, clock: 0, bar: 24 },
  { name: "Android, shrinking the page", device: "Pixel 7", shrinks: true, width: 412, height: 915, above: 540, clock: 0, bar: 0 },
  // No keyboard on screen, so nothing covers the page.
  { name: "computer", device: null, width: 1280, height: 800, above: 800, clock: 0, bar: 0 },
  { name: "small window on a computer", device: null, width: 700, height: 420, above: 420, clock: 0, bar: 0 },
  { name: "narrow window on a computer", device: null, width: 480, height: 700, above: 700, clock: 0, bar: 0 },
];

const shot = (id, date) => ({
  id,
  date,
  doseMg: 72,
  injectionSite: "stomach",
  injectionPosition: "left",
  testosteroneType: "cypionate",
  carrierOil: "grapeseed oil",
  plannedFor: date, // so editing it asks about "Planned for" too
});

/** Lets the test open the keyboard and slide the page, as a phone would. */
function fakeKeyboard(slideFirst) {
  const vv = window.visualViewport;
  const now = { height: null, offsetTop: 0, scale: 1 };
  Object.defineProperty(vv, "height", { get: () => now.height ?? window.innerHeight });
  Object.defineProperty(vv, "offsetTop", { get: () => now.offsetTop });
  Object.defineProperty(vv, "scale", { get: () => now.scale });
  Object.defineProperty(vv, "width", { get: () => window.innerWidth / now.scale });
  window.setVisible = (height, offsetTop, scale = 1) => {
    const resized = now.height !== height;
    const slid = now.offsetTop !== offsetTop;
    Object.assign(now, { height, offsetTop, scale });
    // Nothing promises which of the two a phone sends first.
    const events = [resized && "resize", slid && "scroll"].filter(Boolean);
    if (slideFirst) events.reverse();
    for (const name of events) vv.dispatchEvent(new Event(name));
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
    const close = overlay.querySelector(".sheet-close");
    visible(close, "the ✕");
    // How big the X itself looks, not the circle you tap: it was 10px across,
    // easy to miss, and typed, so each phone's font drew its own.
    const x = close.querySelector("svg path")?.getBoundingClientRect();
    if (!(x?.width >= 12 && x.height >= 12)) wrong.push("the ✕ is too small to see easily");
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

/** The same for a box in the page itself, which always reaches the keyboard. What
 *  can go wrong is something pinned: covering the box, or floating above a gap. */
function outOfPlaceOnPage() {
  const wrong = [];
  const { height, offsetTop: top } = window.visualViewport;
  const bottom = top + height;
  const px = (n) => `${Math.round(n)}px`;
  const field = document.activeElement;
  if (!field.matches("input, textarea")) return ["nothing is being typed in"];
  const f = field.getBoundingClientRect();
  if (f.top < top - 1 || f.bottom > bottom + 1)
    wrong.push("the box being typed in is off the screen");
  const hit = document.elementFromPoint((f.left + f.right) / 2, (f.top + f.bottom) / 2);
  if (hit !== field) wrong.push("the box being typed in is covered by something else");
  const page = document.body.getBoundingClientRect();
  if (page.bottom < bottom - 1)
    wrong.push(`the page ends ${px(bottom - page.bottom)} above the keyboard`);
  for (const el of document.querySelectorAll("body *")) {
    if (getComputedStyle(el).position !== "fixed") continue;
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > top + 1 && r.bottom < bottom - 1)
      wrong.push(`${el.className} floats ${px(bottom - r.bottom)} above the keyboard`);
  }
  return wrong;
}

/** The form scrolls to keep the box being typed in out from behind Save. Every
 *  other time it has to stay where it was put. */
function scrollsByItself({ full, above }) {
  const wrong = [];
  const area = document.querySelector(".shot-form__scroll");
  const field = (name) =>
    [...area.querySelectorAll("label")].find((l) => l.textContent.includes(name)).control;
  const still = (what, change) => {
    const before = area.scrollTop;
    change();
    const moved = Math.round(area.scrollTop - before);
    if (moved) wrong.push(`the form moved ${moved}px by itself ${what}`);
  };
  const reset = (name) => {
    window.setVisible(full, 0);
    field(name).focus({ preventScroll: true });
    area.scrollTop = 0;
  };

  reset("Dose");
  still("while pinching to zoom", () => window.setVisible(full / 3, 0, 3));

  // The first moment of a pinch, with Dose half behind the Save bar.
  reset("Dose");
  const half = field("Dose").getBoundingClientRect();
  window.setVisible(half.top + half.height / 2 + full - area.getBoundingClientRect().bottom, 0);
  area.scrollTop = 0;
  const small = window.visualViewport.height;
  still("as a pinch began", () => window.setVisible(small / 1.008, 0, 1.008));

  // Away from Dose, but not so far that a taller form can't stay there.
  const away = area.scrollHeight - full;
  reset("Dose");
  window.setVisible(above, 0);
  area.scrollTop = away;
  still("when the keyboard closed", () => window.setVisible(full, 0));
  area.scrollTop = away;
  still("with the box scrolled out of view", () => window.setVisible(above, 0));

  // Notes taller than the space for it, scrolled to the line being typed.
  reset("Notes");
  window.setVisible(150 + above / 20, 0);
  const notes = field("Notes").getBoundingClientRect();
  const room = area.getBoundingClientRect();
  if (notes.height <= room.height) wrong.push("Notes fits, so this checks nothing");
  area.scrollTop += notes.bottom - room.bottom - 10;
  still("while typing low down in Notes", () => window.setVisible(145 + above / 20, 0));

  // Pinching with the keyboard up must not drop the form back under the slide.
  const sheet = document.querySelector(".dialog--sheet");
  const pinch = (what, slide, change) => {
    change();
    const { top, bottom } = sheet.getBoundingClientRect();
    if (top < slide - 1 || bottom > slide + above + 1)
      wrong.push(`the form runs ${Math.round(top)} to ${Math.round(bottom)}, not inside ${slide} to ${slide + above}, ${what}`);
  };
  reset("Dose");
  window.setVisible(above, 67);
  pinch("zooming with the keyboard up", 67, () => window.setVisible(above / 1.5, 90, 1.5));
  window.setVisible(full, 0);
  window.setVisible(full / 1.5, 40, 1.5);
  pinch("opening the keyboard zoomed in", 0, () => window.setVisible(above / 1.5, 40, 1.5));

  // Zoomed in, the keyboard still has to leave the box you tapped above Save.
  reset("Dose");
  window.setVisible(full / 1.5, 40, 1.5);
  const dose = field("Dose");
  area.scrollTop += dose.getBoundingClientRect().bottom - area.getBoundingClientRect().bottom;
  window.setVisible(above / 1.5, 40, 1.5);
  const box = dose.getBoundingClientRect();
  const space = area.getBoundingClientRect();
  // On its side a phone can have less space than the box is tall.
  const hidden = box.bottom - space.bottom - Math.max(0, box.height - space.height);
  if (hidden > 1)
    wrong.push(`${Math.round(hidden)}px of Dose is behind Save after opening the keyboard zoomed in`);

  window.setVisible(full, 0);
  return wrong;
}

const TEXT_BOXES = 'textarea, input:not([type="radio"], [type="checkbox"], [type="file"])';

const nameOf = (field) =>
  field.evaluate(
    (el) =>
      el.labels?.[0]?.textContent.trim() || el.getAttribute("aria-label") || el.id || el.type,
  );

/** What to type. Date and time boxes open a picker instead. */
const keysFor = (field) =>
  field.evaluate((el) => {
    if (/^(date|time)$/.test(el.type)) return [];
    return el.type === "number" ? ["1", "2"] : ["l", "e", "f"];
  });

export async function checkTyping(browser, url) {
  const found = await Promise.all(
    SCREENS.map((screen) =>
      typeEverywhere(browser, url, screen).catch((e) => [
        `typing (${screen.name}): ${String(e.message ?? e).split("\n")[0]}`,
      ]),
    ),
  );
  return found.flat();
}

async function typeEverywhere(browser, url, screen) {
  const problems = new Set();
  const { width, height, above, device = "iPhone 13", shrinks } = screen;
  const fake = device && !shrinks;
  const contexts = [];
  /** A phone with these shots on it, opened from the home screen. */
  const open = async (shots) => {
    const context = await browser.newContext({
      ...(device ? devices[device] : {}),
      viewport: { width, height },
      defaultBrowserType: undefined,
      reducedMotion: "reduce",
    });
    contexts.push(context);
    await context.addInitScript(
      ([key, value]) => {
        Object.defineProperty(navigator, "standalone", { value: true });
        localStorage.setItem(key, value);
      },
      [`${PREFIX}shots`, JSON.stringify(shots)],
    );
    if (fake) await context.addInitScript(fakeKeyboard, screen.slideFirst);
    const opened = await context.newPage();
    const cdp = await context.newCDPSession(opened);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: screen.clock, bottom: screen.bar },
    });
    await opened.goto(url, { waitUntil: "load" });
    return opened;
  };
  let page = await open([shot("a", "2026-01-07"), shot("b", "2026-01-14")]);

  const visible = async (h, top) => {
    if (fake) return page.evaluate(([a, b]) => window.setVisible(a, b), [h, top]);
    if (page.viewportSize().height === h) return;
    await page.setViewportSize({ width, height: h });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  };
  const look = async (where, sheet, enough = 1000) => {
    // Matches the width where the form fills the screen (styles.css).
    const wrong = await page.evaluate(outOfPlace, {
      sheet,
      phone: width <= 560,
      enough,
    });
    for (const w of wrong) problems.add(`typing (${screen.name}), ${where}: ${w}`);
  };
  // Slid a little (as in the report), not at all, and as far as it goes. A slide
  // comes first, while the form hasn't yet been scrolled for the keyboard.
  const slides = fake ? [67, 0, height - above] : [0];

  /** Tap each text box, open the keyboard, and type, sliding between keys. */
  const typeIn = async (what, sheet, expected) => {
    const dialog = page.getByRole("dialog");
    const boxes = dialog.locator(TEXT_BOXES);
    const count = await boxes.count();
    if (count < expected)
      problems.add(`typing (${screen.name}): only found ${count} boxes in ${what}`);
    for (let i = 0; i < count; i++) {
      const field = boxes.nth(i);
      const name = await nameOf(field);
      const typed = await keysFor(field);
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

  /** The same for the boxes in one part of the page. */
  const typeInPage = async (what, part, expected) => {
    const boxes = part.locator(TEXT_BOXES).filter({ visible: true });
    await boxes.first().waitFor({ timeout: TIMEOUT });
    const names = [];
    for (let i = 0; i < (await boxes.count()); i++) {
      const field = boxes.nth(i);
      const name = await nameOf(field);
      names.push(name);
      const where = async () => {
        for (const w of await page.evaluate(outOfPlaceOnPage))
          problems.add(`typing (${screen.name}), ${what}, ${name}: ${w}`);
      };
      for (const slide of slides) {
        await visible(height, 0);
        await field.focus();
        // A phone brings the box you tapped to the middle of what is left.
        // Near the top of a page that can't scroll further, it slides less.
        const top = await field.evaluate(
          (el, middle) => {
            const { top, height: h } = el.getBoundingClientRect();
            window.scrollBy(0, top + h / 2 - middle);
            return Math.floor(el.getBoundingClientRect().top);
          },
          slide + above / 2,
        );
        await visible(above, Math.min(slide, Math.max(0, top)));
        await where();
        for (const key of await keysFor(field)) {
          await page.keyboard.press(key);
          await where();
        }
      }
    }
    await visible(height, 0);
    if (names.length < expected)
      problems.add(`typing (${screen.name}): only found ${names.length} boxes in ${what}: ${names}`);
  };

  const closeDialog = async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached", timeout: TIMEOUT });
  };
  const openForm = async (button) => {
    await button.click({ timeout: TIMEOUT });
    await page.getByLabel("Notes").waitFor({ timeout: TIMEOUT });
    await page.waitForTimeout(200); // the form fading in
  };
  const tab = (name) => page.getByRole("button", { name, exact: true }).click();
  const main = page.locator("main");

  await openForm(page.getByRole("button", { name: "Log a shot" }));
  await typeIn("Log a shot", true, 8);
  if (fake)
    for (const w of await page.evaluate(scrollsByItself, { full: height, above }))
      problems.add(`typing (${screen.name}), Log a shot: ${w}`);
  await closeDialog();

  await openForm(page.getByRole("button", { name: /^Edit/ }).first());
  await typeIn("Edit a shot", true, 9);
  await closeDialog();

  await tab("Trends");
  await page.getByRole("tab", { name: "History", exact: true }).click();
  await page.getByRole("button", { name: /^Filters/ }).click();
  await typeInPage("History", main, 3); // search, and two dates

  await tab("Settings");
  await main.getByRole("radio", { name: /so many days/ }).check();
  await typeInPage("Settings", main, 3); // name, start date, number of days

  // The small pop-up with a text box, in Settings.
  await page.getByRole("button", { name: /^Rename/ }).first().click({ timeout: TIMEOUT });
  await page.getByRole("dialog").waitFor({ timeout: TIMEOUT });
  await typeIn("Rename", false, 1);
  await closeDialog();

  // The setup card, on a first visit from the home screen.
  page = await open([]);
  const card = page.locator(".first-shot-card");
  await card.getByRole("radio", { name: /so many days/ }).check();
  await typeInPage("the setup card", card, 3); // number of days, name, start date

  await Promise.all(contexts.map((context) => context.close()));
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
