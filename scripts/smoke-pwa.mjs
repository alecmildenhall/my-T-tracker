// The app-like half of the smoke check: can it be installed, does it open
// offline, and does an open app move onto a new version. All of it against the
// real build in a real browser, because none of it exists in the unit tests'
// environment. Run through scripts/smoke-pages.mjs (npm run smoke).
//
// Each check returns a list of problems, empty when all is well.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, devices } from "playwright";

const DISPLAY_KEY = "hrt-shot-tracker:v1:display";
const SHOTS_KEY = "hrt-shot-tracker:v1:shots";
const PROFILE_KEY = "hrt-shot-tracker:v1:profile";
const TIMEOUT = 15_000;

async function openControlled(context, url) {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: TIMEOUT,
  });
  return page;
}

const logButton = (page) => page.getByRole("button", { name: "Log a shot" });

async function logShot(page, notes) {
  await logButton(page).click();
  await page.getByLabel("Notes").fill(notes);
  await page.getByRole("dialog").getByRole("button", { name: /^save/i }).click();
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: TIMEOUT });
}

const guard = async (what, problems, run) => {
  try {
    await run();
  } catch (e) {
    problems.push(`${what}: ${String(e.message ?? e).split("\n")[0]}`);
  }
};

/** Chrome's own answer to "would you offer to install this?", per app icon. */
export async function checkInstallable(url) {
  const problems = [];
  const titles = { shot: "T-Shot Tracker", notebook: "Notebook", lines: "Tracker" };
  const ids = new Set();
  for (const icon of ["shot", "notebook", "lines"]) {
    await guard(`install (${icon})`, problems, async () => {
      // Full Chromium with a real profile ("" is a temporary one). The default
      // headless shell answers "no problems" whatever the manifest says, and a
      // private window is never offered an install.
      const context = await chromium.launchPersistentContext("", {
        channel: "chromium",
      });
      await context.addInitScript(
        ([key, value]) => localStorage.setItem(key, value),
        [DISPLAY_KEY, JSON.stringify({ appIcon: icon })],
      );
      const page = await openControlled(context, url);
      const cdp = await context.newCDPSession(page);
      const manifest = await cdp.send("Page.getAppManifest");
      if (!manifest.url.endsWith(`manifest-${icon}.webmanifest`))
        problems.push(`install (${icon}): Chrome read ${manifest.url || "no manifest"}`);
      for (const e of manifest.errors)
        problems.push(`install (${icon}): manifest: ${e.message}`);
      const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
      for (const e of installabilityErrors)
        problems.push(`install (${icon}): ${e.errorId}`);
      // Chrome stops at one good icon; the phone may ask for any of them.
      const { icons } = JSON.parse(manifest.data);
      for (const i of icons) {
        const src = new URL(i.src, manifest.url).href;
        const r = await page.request.get(src);
        if (!r.ok()) problems.push(`install (${icon}): ${r.status()} ${src}`);
      }
      ids.add((await cdp.send("Page.getAppId")).appId);
      // What the installed app opens with when its own storage starts empty.
      const opened = await chromium.launchPersistentContext("", {
        channel: "chromium",
      });
      const app = await opened.newPage();
      await app.goto(new URL(JSON.parse(manifest.data).start_url, manifest.url).href);
      await logButton(app).waitFor({ timeout: TIMEOUT });
      if ((await app.title()) !== titles[icon])
        problems.push(`install (${icon}): a new copy is titled "${await app.title()}"`);
      await opened.close();
      await context.close();
    });
  }
  // One app whatever the icon, or changing it would leave two installed.
  if (ids.size !== 1 || !/^https?:/.test([...ids][0]))
    problems.push(`install: the icons are different apps to Chrome: ${[...ids]}`);
  return problems;
}

/** Adding the app from an iPhone. Safari keeps the first manifest a page ever
 *  links, so a page must never link one there: then the name, icon and address
 *  it saves are the ones on the page at that moment. Chromium only stands in
 *  for Safari here; what is checked is what the page offers it. */
export async function checkIPhone(browser, url) {
  const problems = [];
  await guard("iPhone", problems, async () => {
    const context = await browser.newContext({
      ...devices["iPhone 13"],
      defaultBrowserType: undefined,
    });
    await context.addInitScript(() => {
      window.manifests = 0;
      new MutationObserver(() => {
        if (document.querySelector('link[rel="manifest"]')) window.manifests++;
      }).observe(document, { childList: true, subtree: true, attributes: true });
    });
    const page = await context.newPage();
    // The iPhone's clock (top) and home bar (bottom), as its installed app has.
    const cdp = await context.newCDPSession(page);
    const insets = { top: 47, bottom: 34, left: 0, right: 0 };
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url, { waitUntil: "load" });
    await logButton(page).waitFor({ timeout: TIMEOUT });

    const outside = async (where, selector) => {
      const boxes = await page.locator(selector).evaluateAll((all) =>
        all.map((el) => {
          const { top, bottom } = el.getBoundingClientRect();
          return { name: el.textContent || el.ariaLabel, top, bottom };
        }),
      );
      if (!boxes.length) problems.push(`iPhone: no ${selector} in ${where}`);
      for (const b of boxes)
        if (b.top < insets.top || b.bottom > 844 - insets.bottom)
          problems.push(`iPhone: "${b.name}" is under the clock or home bar in ${where}`);
    };
    await outside("the tab bar", ".tab");
    await outside("Home", ".greeting");
    await logButton(page).click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(400);
    await outside("the log sheet", ".sheet-close, .shot-form__save");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });

    // Turned sideways, where there is no clock, and back. An iPhone can go on
    // saying there is none (seen 2026-12-24).
    const sideways = { top: 0, bottom: 21, left: 47, right: 47 };
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: sideways });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(100);
    const gap = await page.evaluate(
      () => getComputedStyle(document.querySelector(".app-root")).paddingTop,
    );
    if (gap !== "24px") problems.push(`iPhone: ${gap} above the page sideways`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    await outside("Home after a turn", ".greeting");
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("radio", { name: "Notebook" }).check();
    await page.waitForTimeout(100);
    const offered = await page.evaluate(() => ({
      manifests: window.manifests,
      name: document.querySelector('meta[name="apple-mobile-web-app-title"]').content,
      icon: document.querySelector('link[rel="apple-touch-icon"]').href,
      address: location.href,
    }));
    if (offered.manifests) problems.push("iPhone: the page linked a manifest");
    if (offered.name !== "Notebook") problems.push(`iPhone: named "${offered.name}"`);
    if (!offered.icon.endsWith("notebook-180.png"))
      problems.push(`iPhone: icon ${offered.icon}`);
    // Scrolled content stops at the clock instead of showing behind it.
    await page.evaluate(() => window.scrollTo(0, 600));
    const behindClock = await page.evaluate(
      () => document.elementFromPoint(195, 20)?.closest("#root")?.id,
    );
    if (behindClock) problems.push("iPhone: the page scrolls behind the clock");
    await context.close();

    // The new copy opens that address with empty storage.
    const fresh = await browser.newContext();
    const added = await fresh.newPage();
    await added.goto(offered.address, { waitUntil: "load" });
    await logButton(added).waitFor({ timeout: TIMEOUT });
    await added.getByRole("button", { name: "Settings", exact: true }).click();
    if (!(await added.getByRole("radio", { name: "Notebook" }).isChecked()))
      problems.push("iPhone: a copy added as Notebook shows another icon as chosen");
    await fresh.close();
  });
  return problems;
}

/** A very small phone with text at double size: nothing on a shot's card may
 *  run past its edge, on Home or in History. Delete and the pain label did. */
export async function checkLargeText(browser, url) {
  const problems = [];
  await guard("large text", problems, async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
    const shot = { id: "a", date: "2026-01-07", time: "09:00", pain: "moderate" };
    await context.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [SHOTS_KEY, JSON.stringify([shot])],
    );
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await page.evaluate(() => document.fonts.ready);

    const inside = async (where) => {
      const card = page.locator(".shot-list-item");
      await card.getByRole("button", { name: "Delete" }).waitFor({ timeout: TIMEOUT });
      const past = await card.evaluate((el) => {
        const edge = el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
        return [...el.querySelectorAll("*")]
          .filter((c) => c.getBoundingClientRect().right > edge + 0.5)
          .map((c) => c.textContent);
      });
      for (const text of past)
        problems.push(`large text: "${text}" runs past the shot's card in ${where}`);
    };
    await inside("Home");
    const outside = await page.locator(".tabbar").evaluate((bar) => {
      const { left, right } = bar.getBoundingClientRect();
      return [...bar.querySelectorAll("span")]
        .filter((el) => {
          const at = el.getBoundingClientRect();
          return at.left < left + 4 || at.right > right - 4;
        })
        .map((el) => el.textContent);
    });
    for (const text of outside) problems.push(`large text: "${text}" runs out of the tab bar`);
    await page.getByRole("button", { name: "Trends", exact: true }).click();
    await page.getByRole("tab", { name: "History", exact: true }).click();
    await inside("History");
    await context.close();
  });
  await guard("large text", problems, async () => {
    // The tabs and big titles grow less only where the phone's setting is
    // followed. Someone who enlarges a browser's own text gets all of it.
    const { context: c, page: p } = await openWithShots(browser, url, { width: 390, height: 844 });
    const sizes = () =>
      p.evaluate(() =>
        [".tab", ".greeting"].map((s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize)),
      );
    const usual = await sizes();
    await p.addStyleTag({ content: "html { font-size: 200% !important; }" });
    const large = await sizes();
    if (large.some((px, i) => px < usual[i] * 1.99))
      problems.push(`large text: at 200% the tabs and greeting went from ${usual} to only ${large}`);
    // A long greeting can fill the page on a computer, and its wavy line with it.
    await p.setViewportSize({ width: 1280, height: 844 });
    const [line, room] = await p.evaluate(() => [
      document.querySelector(".title-wave__line path").getBBox().width,
      document.querySelector(".title-wave").parentElement.clientWidth,
    ]);
    if (line < room) problems.push(`large text: the line under a title is ${line}px of a possible ${room}px`);
    await c.close();
    for (const [width, size] of [[320, 130], [390, 200], [320, 200]]) {
      const { context, page } = await openWithShots(browser, url, { width, height: 844 });
      const at = `at ${width} wide with ${size}% text`;
      await page.addStyleTag({ content: `html { font-size: ${size}% !important; }` });
      for (const tab of ["Home", "Trends", "Settings"]) {
        await page.locator(".tab", { hasText: tab }).click();
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        if (wide > width) problems.push(`large text: ${tab} is ${wide} wide ${at}`);
        if (tab !== "Trends") continue;
        // Neighbors in a chart's card, by the text they really paint.
        const over = await page.locator(".trends__card").evaluateAll((cards) => {
          const box = (el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect();
          };
          return cards.flatMap((card) => {
            const bad = [];
            const hint = card.querySelector(".trends__hint");
            const headline = card.querySelector(".trends__headline");
            const plot = card.querySelector(".sitebars, .trends__chart, svg");
            if (hint && headline && box(hint).top < box(headline).bottom - 1)
              bad.push(`"${hint.textContent}" is over the sentence above it`);
            if (hint && plot && box(hint).bottom > plot.getBoundingClientRect().top + 1)
              bad.push(`"${hint.textContent}" is over the chart`);
            const edge = card.getBoundingClientRect().right;
            for (const el of card.querySelectorAll(".sitebars__group"))
              if (el.getBoundingClientRect().right > edge)
                bad.push(`"${el.textContent}" is outside its card`);
            const labels = [...card.querySelectorAll(".sitebars__label")];
            for (const l of labels)
              if (box(l).width > l.getBoundingClientRect().width + 1)
                bad.push(`"${l.textContent}" runs past its column`);
            return bad;
          });
        });
        for (const what of over) problems.push(`large text: ${what} ${at}`);
        // Columns on a second line, picked at full height: the callout rests above
        // the bar and has to fit under the names on the line before.
        const answers = page.locator(".sitebars--answers .sitebars__group");
        await answers.locator(".sitebars__bar").evaluateAll((bars) =>
          bars.forEach((b) => b.style.setProperty("--h", "100%")),
        );
        if (!(await answers.count())) problems.push(`large text: found no mood chart ${at}`);
        for (const answer of await answers.all()) {
          await answer.click();
          const hidden = await answer.evaluate((el) => {
            const pin = document.querySelector(".pin .pin__box").getBoundingClientRect();
            const line = el.getBoundingClientRect().top;
            return [...document.querySelectorAll(".sitebars--answers .sitebars__label")]
              .filter((l) => {
                const range = document.createRange();
                range.selectNodeContents(l);
                const { top, bottom } = range.getBoundingClientRect();
                return top < line && bottom > pin.top + 1;
              })
              .map((l) => l.textContent);
          });
          for (const name of hidden)
            problems.push(`large text: a callout covers "${name}" ${at}`);
        }
      }
      await context.close();
    }
  });
  await guard("phone text size", problems, async () => {
    // An iPhone's own text size setting, faked: Chrome doesn't have it.
    const { context, page } = await openWithShots(browser, url, { width: 390, height: 844 }, () => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (...asked) =>
        /touch-callout|apple-system-body/.test(asked.join()) || supports(...asked);
      const sheet = new CSSStyleSheet();
      document.adoptedStyleSheets = [sheet];
      window.phoneText = (px) =>
        sheet.replaceSync(`[data-text-size] { font-size: ${px}px !important; }`);
      window.phoneText(17);
    });
    const bar = () =>
      page.evaluate(() => {
        const probe = document.createElement("div");
        probe.style.cssText = "position: absolute; height: var(--tabbar-room)";
        document.body.append(probe);
        const room = probe.offsetHeight;
        probe.remove();
        return { room, height: document.querySelector(".tabbar").offsetHeight };
      });
    const rootSize = () => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    if ((await rootSize()) !== "16px")
      problems.push(`phone text size: the usual setting changed the text to ${await rootSize()}`);
    const usual = await bar();
    for (const [px, want] of [[23, 21.6], [34, 32], [14, 14.4]]) {
      await page.evaluate((size) => window.phoneText(size), px);
      await page
        .waitForFunction(
          (w) => Math.abs(parseFloat(getComputedStyle(document.documentElement).fontSize) - w) < 0.1,
          want,
          { timeout: TIMEOUT },
        )
        .catch(async () =>
          problems.push(`phone text size: ${px}px on the phone gave ${await rootSize()}, not ${want}px`),
        );
      const { room, height } = await bar();
      if (room < height)
        problems.push(`phone text size: the tab bar is ${height}px at ${px}px, but only ${room}px is kept clear`);
      if (height > usual.height * 1.4)
        problems.push(`phone text size: the tab bar grew from ${usual.height}px to ${height}px`);
    }
    // Changed while a chart is on screen (Control Center can do it), the charts
    // have to end up as they would if opened at that size.
    await page.locator(".tab", { hasText: "Trends" }).click();
    const layout = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".pin__lane, .sitebars__group")]
          .map((el) => {
            const { width, height } = el.getBoundingClientRect();
            return `${el.className} ${Math.round(width)}x${Math.round(height)}`;
          })
          .join("\n"),
      );
    const settle = () => page.evaluate(() => new Promise((r) => setTimeout(r, 250)));
    for (const px of [34, 21, 17]) {
      await page.locator("[role=slider]").first().focus();
      await page.keyboard.press("End");
      await page.evaluate((size) => window.phoneText(size), px);
      await settle();
      const over = await page.evaluate(() => {
        const box = document.querySelector(".pin .pin__box").getBoundingClientRect();
        const lane = document.querySelector(".pin__lane--line").getBoundingClientRect();
        const leader = document.querySelector(".pin .pin__leader").getBoundingClientRect();
        return { box: box.bottom - lane.bottom, leader: leader.bottom - lane.bottom };
      });
      if (over.box > 0) problems.push(`phone text size: at ${px}px the callout is ${over.box}px over the chart`);
      if (Math.abs(over.leader) > 6)
        problems.push(`phone text size: at ${px}px the callout's line ends ${over.leader}px from the chart`);
      await page.keyboard.press("Escape");
      await settle();
      const live = await layout();
      await page.locator(".tab", { hasText: "Home" }).click();
      await page.locator(".tab", { hasText: "Trends" }).click();
      await settle();
      const fresh = await layout();
      if (live !== fresh)
        problems.push(`phone text size: Trends kept its old layout at ${px}px:\n${live}\nnot\n${fresh}`);
    }
    await context.close();
  });
  return problems;
}

/** Enough logged to draw every chart, on a weekly schedule. */
async function openWithShots(browser, url, viewport, before = () => {}) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(before);
  const day = (ago) =>
    new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const offDays = ["right-after", "here-and-there", "right-before", "most-of-the-time"];
  const shots = [35, 28, 21, 14, 7].map((ago, i) => ({
    id: `s${i}`,
    date: day(ago),
    plannedFor: day(ago),
    doseMg: 50 + i,
    injectionSite: i === 4 ? "stomach" : "thigh",
    // Three columns for the thigh, one of them the widest: "No position".
    injectionSitePosition: [undefined, "left", "right", "right"][i % 4],
    pain: "moderate",
    offDays: offDays[i % 4],
  }));
  const profile = {
    firstRunDone: true,
    scheduleMode: "grid",
    shotDays: ["wednesday"],
    intervalDays: 7,
  };
  await context.addInitScript(
    (stored) => {
      for (const [key, value] of stored) localStorage.setItem(key, value);
    },
    [
      [SHOTS_KEY, JSON.stringify(shots)],
      [PROFILE_KEY, JSON.stringify(profile)],
    ],
  );
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "load" });
  await logButton(page).waitFor({ timeout: TIMEOUT });
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

/** Pressing Tab through a screen: the tab bar is pinned over the page, and must
 *  never cover the control that has focus. */
export async function checkKeyboard(browser, url) {
  const problems = [];
  await guard("keyboard", problems, async () => {
    const { context, page } = await openWithShots(browser, url, { width: 390, height: 844 });
    for (const tab of ["Home", "Settings"]) {
      await page.locator(".tab", { hasText: tab }).click();
      await page.locator(".skip-link").first().focus();
      let stops = 0;
      for (; stops < 100; stops++) {
        await page.keyboard.press("Tab");
        const at = await page.evaluate(() => {
          const el = document.activeElement;
          const bar = document.querySelector(".tabbar");
          if (el === document.body || bar.contains(el)) return null;
          // A radio or switch can be invisible, laid over what you see.
          const shown = el.closest("label") ?? el;
          return {
            name: el.ariaLabel || shown.textContent || el.name,
            under: shown.getBoundingClientRect().bottom - bar.getBoundingClientRect().top,
          };
        });
        if (!at) break;
        if (at.under > 0)
          problems.push(`keyboard: the tab bar covers "${at.name}" on ${tab}`);
      }
      if (stops < 5) problems.push(`keyboard: only ${stops} stops on ${tab}`);
    }
    await context.close();
  });
  return problems;
}

/**
 * An iPhone can light a tab up and never send the tap, because the finger slid a
 * little (seen 2026-12-26). Real touches, sliding far enough to start a scroll,
 * with every tap thrown away, as the iPhone does. Every tab has to switch.
 */
export async function checkTabs(browser, url) {
  const problems = [];
  await guard("tabs", problems, async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    // Enough shots that every page has something to scroll.
    const shots = Array.from({ length: 12 }, (_, i) => ({
      id: `s${i}`,
      date: `2026-01-${String(i + 10)}`,
      pain: "mild",
      injectionSite: "thigh",
    }));
    await context.addInitScript(
      ([key, value]) => {
        localStorage.setItem(key, value);
        window.addEventListener("click", (e) => e.stopImmediatePropagation(), true);
      },
      [SHOTS_KEY, JSON.stringify(shots)],
    );
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    await logButton(page).waitFor({ timeout: TIMEOUT });
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints });

    const slideOn = async (tab, name, [dx, dy]) => {
      const box = await tab.boundingBox();
      const x = box.x + box.width / 2 - dx / 2;
      const y = box.y + box.height / 2 - dy / 2;
      await touch("touchStart", { x, y });
      for (const part of [0.25, 0.5, 0.75, 1])
        await touch("touchMove", { x: x + dx * part, y: y + dy * part });
      await touch("touchEnd");
      const chosen = await tab
        .and(page.locator('[aria-current="page"], [aria-selected="true"]'))
        .waitFor({ timeout: 1000 })
        .then(() => true, () => false);
      if (!chosen)
        problems.push(`tabs: ${name} did not open when the finger slid ${dx}, ${dy}`);
    };
    const bar = (name) =>
      page.locator(".tabbar").getByRole("button", { name, exact: true });
    const segment = (name) => page.getByRole("tab", { name, exact: true });
    for (const slide of [[0, 0], [0, -24], [0, 24], [30, 0], [-30, 0]]) {
      await slideOn(bar("Trends"), "Trends", slide);
      await slideOn(segment("History"), "History", slide);
      await slideOn(segment("Trends"), "Trends (the segment)", slide);
      await slideOn(bar("Settings"), "Settings", slide);
      await slideOn(bar("Home"), "Home", slide);
    }
    await context.close();
  });
  return problems;
}

/**
 * Turning an iPhone sideways and back could leave the tab bar as wide as the
 * sideways screen, with Trends and Settings off the edge (seen 2026-12-24). The
 * page itself was back to its right width: Safari kept the old size only for
 * things pinned to the screen. Chrome never does that, so the leftover size is
 * recreated here by pinning them to a box as wide as the sideways screen.
 */
export async function checkRotation(browser, url) {
  const problems = [];
  await guard("rotation", problems, async () => {
    const upright = { width: 390, height: 844 };
    const sideways = { width: 844, height: 390 };
    const context = await browser.newContext({
      ...devices["iPhone 13"],
      viewport: upright,
      defaultBrowserType: undefined,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    await logButton(page).waitFor({ timeout: TIMEOUT });

    const offScreen = async (when, selector) => {
      const boxes = await page.locator(selector).evaluateAll((all) =>
        all.map((el) => {
          const { left, right } = el.getBoundingClientRect();
          return { name: el.textContent || el.className, left, right };
        }),
      );
      if (!boxes.length) problems.push(`rotation: no ${selector} ${when}`);
      const { width } = page.viewportSize();
      for (const b of boxes)
        if (b.left < 0 || b.right > width)
          problems.push(
            `rotation: "${b.name}" is off the screen ${when} (${b.left} to ${b.right} of ${width})`,
          );
    };

    for (const size of [sideways, upright, sideways, upright]) {
      await page.setViewportSize(size);
      await offScreen(`at ${size.width} wide`, ".tab");
    }

    // A filter is worked out again for every pixel of an element that changes
    // size. On whole cards that held the turned page back (seen 2026-12-24),
    // so only small things may have one.
    for (const tab of ["Trends", "Settings", "Home"]) {
      await page.locator(".tab", { hasText: tab }).click();
      const large = await page.evaluate(() =>
        [...document.querySelectorAll("body *")].flatMap((el) => {
          const { height } = el.getBoundingClientRect();
          return ["", "::before", "::after"]
            .filter((part) => {
              const style = getComputedStyle(el, part || null);
              return (
                height > 80 && style.filter !== "none" && style.content !== "none"
              );
            })
            .map((part) => `${el.className}${part}`);
        }),
      );
      for (const name of new Set(large))
        problems.push(`rotation: "${name}" on ${tab} is large and has a filter`);
    }

    // The charts are drawn at a measured width. Measured a step late, they are
    // painted once at the width from before the turn, and the page jumps. Never
    // measured again, they stay that width. Both leave a chart that does not
    // fill the box it is drawn in. Nor may it run past its card.
    await page.evaluate((shots) => localStorage.setItem(...shots), [
      SHOTS_KEY,
      JSON.stringify(
        // Recent, so they are always inside the range Trends opens on.
        [21, 14, 7].map((daysAgo, i) => ({
          id: `turn-${i}`,
          date: new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10),
          doseMg: 50 + i,
        })),
      ),
    ]);
    await page.reload({ waitUntil: "load" });
    await page.locator(".tab", { hasText: "Trends" }).click();
    await page.locator(".trends__card svg").first().waitFor();
    // Each frame, a new IntersectionObserver reports the sizes the browser is
    // about to paint: it runs after layout and after the charts have measured
    // themselves. Asking for sizes from a script later is not the same: a turn
    // can arrive in between, and the script then sees a width that was never
    // painted. That failed about 1 run in 50 (2026-12-25).
    await page.evaluate(() => {
      window.off = 0;
      window.past = 0;
      window.paintedAt = null;
      const frame = () => {
        const charts = [...document.querySelectorAll(".trends__card svg")].map(
          (svg) => [svg, svg.parentElement, svg.closest(".trends__card")],
        );
        const observer = new IntersectionObserver((entries) => {
          observer.disconnect();
          // A busy machine can deliver a later frame's sizes along with these.
          // Mixing the two would compare a chart with its box before the turn.
          const frameTime = entries[0].time;
          const box = new Map(
            entries
              .filter((e) => e.time === frameTime)
              .map((e) => [e.target, e.boundingClientRect]),
          );
          for (const [svg, parent, card] of charts) {
            const off = Math.abs(box.get(svg).width - box.get(parent).width);
            if (off > 1) window.off = Math.max(window.off, off);
            const past = box.get(svg).right - box.get(card).right;
            if (past > 1) window.past = Math.max(window.past, past);
          }
          window.paintedAt = entries[0].rootBounds.width;
        });
        for (const el of new Set(charts.flat())) observer.observe(el);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    for (const size of [sideways, upright, sideways, upright, sideways, upright]) {
      await page.setViewportSize(size);
      // Not a fixed wait: a slow machine might not have painted the turn yet.
      await page.waitForFunction((w) => window.paintedAt === w, size.width, {
        timeout: TIMEOUT,
      });
    }
    const { off, past } = await page.evaluate(() => ({
      off: window.off,
      past: window.past,
    }));
    if (off)
      problems.push(`rotation: a chart was painted ${Math.round(off)}px off its width`);
    if (past)
      problems.push(`rotation: a chart ran ${Math.round(past)}px past its card`);
    await page.locator(".tab", { hasText: "Home" }).click();

    await page.addStyleTag({
      content: `#root, body { width: ${sideways.width}px; transform: translateX(0); }`,
    });
    const pinnedTo = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText = "position: fixed; left: 0; right: 0";
      document.getElementById("root").append(probe);
      const { width } = probe.getBoundingClientRect();
      probe.remove();
      return width;
    });
    if (pinnedTo !== sideways.width)
      problems.push(`rotation: the leftover size was not recreated (${pinnedTo})`);
    await offScreen("with the sideways size left over", ".tab");
    await logButton(page).click();
    await page.getByRole("dialog").waitFor();
    await offScreen(
      "with the sideways size left over",
      ".dialog-overlay, .sheet-close, .shot-form__save",
    );
    await context.close();
  });
  return problems;
}

/** One visit, then no network at all: it opens, saves a shot, and keeps it. */
export async function checkOffline(browser, url) {
  const problems = [];
  await guard("offline", problems, async () => {
    const context = await browser.newContext();
    const page = await openControlled(context, url);
    const elsewhere = [];
    context.on("request", (r) => {
      if (new URL(r.url()).origin !== new URL(url).origin) elsewhere.push(r.url());
    });
    await context.setOffline(true);
    // Prove the network is really off, or everything below passes for free.
    const reached = await page.evaluate(
      (u) => fetch(u, { cache: "no-store" }).then(() => true, () => false),
      `${url}not-saved-${Date.now()}`,
    );
    if (reached) problems.push("offline: the network was not actually off");
    await page.reload({ waitUntil: "load" });
    await logShot(page, "logged offline");
    // A fresh tab, as when the app is closed and opened again.
    await page.close();
    const again = await context.newPage();
    await again.goto(url, { waitUntil: "load" });
    await logButton(again).waitFor({ timeout: TIMEOUT });
    const saved = await again.evaluate((k) => localStorage.getItem(k), SHOTS_KEY);
    if (!saved?.includes("logged offline"))
      problems.push("offline: the shot logged offline was not kept");
    await again.evaluate(() => document.fonts.ready);
    const font = await again.evaluate(() =>
      [...document.fonts].some((f) => f.status === "loaded"),
    );
    if (!font) problems.push("offline: the app's font did not load");
    if (elsewhere.length) problems.push(`offline: asked other sites for ${elsewhere}`);
    await context.close();
  });
  return problems;
}

// Stand in for the phone's app switcher: hidden, time passes, visible.
const leavePage = (page, minutes) =>
  page.evaluate((ms) => {
    const show = (v) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => v,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    const now = Date.now;
    show("hidden");
    const at = now() + ms;
    Date.now = () => at;
    show("visible");
    Date.now = now;
  }, minutes * 60_000);

const updateButton = (page) => page.getByRole("button", { name: "Update now" });

/** Waits for the app to offer the new version. */
const offered = (page) => updateButton(page).waitFor({ timeout: TIMEOUT });

const movedOn = (page) =>
  page.waitForFunction(
    () => document.documentElement.dataset.version === "new",
    null,
    { timeout: TIMEOUT },
  );

const newIndex = (html) =>
  String(html).replace("<html ", '<html data-version="new" ');

/** The same build dressed up as a newer one. */
function newVersion(file, body) {
  if (file === "index.html") return newIndex(body);
  if (file === "sw.js") {
    // The script gets a new revision too, so it is fetched again: the crash
    // check serves a broken one under the same name.
    const text = String(body);
    const index = newIndex(readFileSync(new URL("../dist/index.html", import.meta.url)));
    const hash = createHash("sha384").update(index).digest("base64");
    const next = text
      .replace(/(url:"index\.html",revision:")[^"]+/, "$1smoke-new-version")
      .replace(/(integrity:"sha384-)[^"]+/, `$1${hash}`)
      .replace(/(url:"assets\/[^"]+\.js",revision:)null/g, '$1"smoke-new-version"');
    if (next === text) throw new Error("could not make a new version of sw.js");
    return next;
  }
  return body;
}

/** A page opened with a hard reload has no service worker in charge of it, and
 *  must still move onto a new version. */
export async function checkHardReload(browser, url, publish) {
  const problems = [];
  await guard("hard reload", problems, async () => {
    const context = await browser.newContext();
    const page = await openControlled(context, url);
    const cdp = await context.newCDPSession(page);
    const loaded = page.waitForEvent("load");
    await cdp.send("Page.reload", { ignoreCache: true });
    await loaded;
    await logButton(page).waitFor({ timeout: TIMEOUT });
    if (await page.evaluate(() => navigator.serviceWorker.controller !== null))
      throw new Error("the hard reload did not skip the service worker");
    publish(newVersion);
    await leavePage(page, 1);
    // Nothing is in charge of the page, so the new version takes over at once.
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
      null,
      { timeout: TIMEOUT },
    );
    await offered(page);
    await updateButton(page).click();
    await movedOn(page).catch(() =>
      problems.push("hard reload: never moved onto the new version"),
    );
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}

/** Pages can send the new service worker with the old page for a few minutes
 *  after a publish. Saving that pair would open a blank screen every time. */
export async function checkMixedPublish(browser, url, publish) {
  const problems = [];
  await guard("mixed publish", problems, async () => {
    const context = await browser.newContext();
    const page = await openControlled(context, url);
    publish((file, body) => (file === "sw.js" ? newVersion(file, body) : body));
    const state = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      const found = new Promise((resolve) =>
        r.addEventListener("updatefound", () => resolve(r.installing), { once: true }),
      );
      await r.update();
      const worker = await found;
      while (worker.state === "installing")
        await new Promise((next) => setTimeout(next, 50));
      return worker.state;
    });
    if (state !== "redundant")
      problems.push(`mixed publish: kept an old page under a new version (${state})`);
    // Once the host catches up, the next look gets it.
    publish(newVersion);
    await leavePage(page, 1);
    await offered(page);
    await updateButton(page).click();
    await movedOn(page).catch(() =>
      problems.push("mixed publish: never recovered"),
    );
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}

/** The same mismatch on the very first visit: the browser drops the failed
 *  install altogether, so coming back has to start it over. */
export async function checkFirstInstallRetry(browser, url, publish) {
  const problems = [];
  await guard("first install", problems, async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    publish((file, body) => (file === "sw.js" ? newVersion(file, body) : body));
    await page.goto(url, { waitUntil: "load" });
    await logButton(page).waitFor({ timeout: TIMEOUT });
    // Long enough for the refused install to be thrown away.
    await page.waitForTimeout(2_000);
    if (await page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration())))
      throw new Error("the mismatched first install was not refused");
    publish(newVersion);
    await leavePage(page, 1);
    await page
      .waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
        timeout: TIMEOUT,
      })
      .catch(() => problems.push("first install: never tried again"));
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}

/** A version that crashes is out, its fix is published, and Reload on the
 *  crash screen has to open the fix rather than the saved broken files. */
export async function checkCrashFix(browser, url, publish) {
  const problems = [];
  await guard("crash", problems, async () => {
    publish((file, body) => {
      if (!/^assets\/index-.*\.js$/.test(file)) return body;
      const text = String(body);
      const broken = text.replaceAll(
        '"+ Log a shot"',
        '(()=>{throw new Error("broken release")})()',
      );
      if (broken === text) throw new Error("could not break the app");
      return broken;
    });
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    const reload = page.getByRole("button", { name: "Reload" });
    await reload.waitFor({ timeout: TIMEOUT });
    const gaps = await page.evaluate(() => {
      const range = document.createRange();
      return [...document.querySelectorAll('[role="alert"] > *')].flatMap((el) => {
        range.selectNodeContents(el);
        const { left, right, top } = range.getBoundingClientRect();
        return [left, innerWidth - right, top];
      });
    });
    if (!(Math.min(...gaps) >= 16))
      problems.push(`crash: the text is ${Math.min(...gaps)}px from the edge of the screen`);
    // The crash took App with it, and the registering App does. Someone who
    // already had the app has a service worker, so stand in for that.
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: "load" });
    await reload.waitFor({ timeout: TIMEOUT });
    publish(newVersion);
    await reload.click();
    await logButton(page)
      .waitFor({ timeout: TIMEOUT })
      .catch(() => problems.push("crash: Reload opened the broken version again"));
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}

/**
 * Publish a second version, then reload two open tabs. The browser goes on
 * serving the old one, so both must offer it, and still after one has taken it.
 */
export async function checkTwoTabs(browser, url, publish) {
  const problems = [];
  await guard("two tabs", problems, async () => {
    const context = await browser.newContext();
    const tabs = [
      await openControlled(context, url),
      await openControlled(context, url),
    ];
    publish(newVersion);
    await Promise.all(tabs.map((page) => page.reload()));
    await Promise.all(tabs.map(offered));
    const loads = tabs.map(() => 0);
    tabs.forEach((page, i) => page.on("load", () => loads[i]++));
    for (const [i, page] of tabs.entries()) {
      await updateButton(page).click();
      await movedOn(page).catch(() =>
        problems.push(`two tabs: tab ${i + 1} kept the old version`),
      );
      await page.waitForTimeout(1_000);
      if (loads[i] !== 1 || (i === 0 && loads[1] !== 0))
        problems.push(`two tabs: loaded ${loads.join(" and ")} times`);
    }
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}

/** "Update anyway" reloads as its question closes, and closing a dialog steps
 *  back in the browser's history, which can cancel a reload already asked for. */
export async function checkUpdateAnyway(browser, url, publish) {
  const problems = [];
  await guard("update anyway", problems, async () => {
    const context = await browser.newContext();
    const page = await openControlled(context, url);
    publish(newVersion);
    await leavePage(page, 1);
    await offered(page);
    await logButton(page).click();
    await page.getByLabel("Notes").fill("half written");
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await updateButton(page).click();
    await page.getByRole("button", { name: "Update anyway" }).click();
    await movedOn(page).catch(() =>
      problems.push("update anyway: never moved onto the new version"),
    );
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}

/**
 * Publish a second version while the app is open, leave, and come back.
 * `publish` sets how the server changes each file it sends.
 */
export async function checkUpdate(browser, url, publish) {
  const problems = [];
  await guard("update", problems, async () => {
    const context = await browser.newContext();
    const page = await openControlled(context, url);
    let loads = 0;
    page.on("load", () => loads++);
    const settle = () => page.waitForTimeout(1_000);
    await settle();
    if (await updateButton(page).count())
      problems.push("update: offered an update on a first visit");

    // Coming back once must be enough, though that is when it first looks.
    publish(newVersion);
    await leavePage(page, 10);
    await offered(page);
    // However long it has been away, it is never moved without asking.
    await leavePage(page, 60);
    await settle();
    if (loads) problems.push("update: reloaded by itself");

    // A shot started and closed lives in memory only, so it asks first.
    await logButton(page).click();
    await page.getByLabel("Notes").fill("half written");
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await updateButton(page).click();
    await page.getByRole("button", { name: "Finish the shot" }).click();
    if ((await page.getByLabel("Notes").inputValue()) !== "half written")
      problems.push("update: the half-written shot was not kept");
    await page.getByRole("dialog").getByRole("button", { name: /^save/i }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    if (loads) problems.push("update: reloaded over a half-written shot");

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await updateButton(page).click();
    await movedOn(page).catch(() =>
      problems.push("update: never moved onto the new version"),
    );
    await settle();
    if (loads !== 1) problems.push(`update: loaded ${loads} times, expected 1`);
    if (!(await page.getByRole("radio", { name: "Notebook" }).count()))
      problems.push("update: did not come back to the same tab");
    if (await updateButton(page).count())
      problems.push("update: still offered after updating");
    const saved = await page.evaluate((k) => localStorage.getItem(k), SHOTS_KEY);
    if (!saved?.includes("half written"))
      problems.push("update: a saved shot did not survive the update");
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}
