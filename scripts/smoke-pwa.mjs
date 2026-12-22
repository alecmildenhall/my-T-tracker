// The app-like half of the smoke check: can it be installed, does it open
// offline, and does an open app move onto a new version. All of it against the
// real build in a real browser, because none of it exists in the unit tests'
// environment. Run through scripts/smoke-pages.mjs (npm run smoke).
//
// Each check returns a list of problems, empty when all is well.

const DISPLAY_KEY = "hrt-shot-tracker:v1:display";
const SHOTS_KEY = "hrt-shot-tracker:v1:shots";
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
export async function checkInstallable(browser, url) {
  const problems = [];
  for (const icon of ["shot", "notebook", "lines"]) {
    await guard(`install (${icon})`, problems, async () => {
      const context = await browser.newContext();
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
        // A clean test profile counts as private browsing, where Chrome never
        // offers to install anything. It says nothing about the app.
        if (e.errorId !== "in-incognito")
          problems.push(`install (${icon}): ${e.errorId}`);
      // Chrome stops at one good icon; the phone may ask for any of them.
      const { icons } = JSON.parse(manifest.data);
      for (const i of icons) {
        const src = new URL(i.src, manifest.url).href;
        const r = await page.request.get(src);
        if (!r.ok()) problems.push(`install (${icon}): ${r.status()} ${src}`);
      }
      await context.close();
    });
  }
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
    const version = () =>
      page.evaluate(() => document.documentElement.dataset.version ?? "old");

    // Stand in for the phone's app switcher: hidden, time passes, visible.
    const leaveFor = (minutes) =>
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
    const settle = () => page.waitForTimeout(1_000);

    publish((file, body) => {
      if (file === "index.html")
        return String(body).replace("<html ", '<html data-version="new" ');
      if (file === "sw.js") {
        const text = String(body);
        const next = text.replace(
          /(url:"index\.html",revision:")[^"]+/,
          "$1smoke-new-version",
        );
        if (next === text) throw new Error("could not make a new version of sw.js");
        return next;
      }
      return body;
    });

    // Coming back looks for the new version and downloads it, no more.
    await leaveFor(1);
    // Polled inside the page: waitForFunction takes the promise itself as a yes,
    // which made every "did not reload yet" below pass with nothing waiting.
    const waiting = await page.evaluate(async (timeout) => {
      const until = Date.now() + timeout;
      while (Date.now() < until) {
        const r = await navigator.serviceWorker.getRegistration();
        if (r?.waiting) return true;
        await new Promise((next) => setTimeout(next, 50));
      }
      return false;
    }, TIMEOUT);
    if (!waiting) throw new Error("the new version was never downloaded");
    await leaveFor(1);
    await settle();
    if (loads) problems.push("update: reloaded after a one-minute absence");

    // A shot started and closed lives in memory only, so it must wait.
    await logButton(page).click();
    await page.getByLabel("Notes").fill("half written");
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await leaveFor(10);
    await settle();
    if (loads) problems.push("update: reloaded and lost a half-written shot");
    await logButton(page).click();
    if ((await page.getByLabel("Notes").inputValue()) !== "half written")
      problems.push("update: the half-written shot was not kept");
    await page.getByRole("dialog").getByRole("button", { name: /^save/i }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });

    // Now nothing would be lost.
    await leaveFor(10);
    await page
      .waitForFunction(
        () => document.documentElement.dataset.version === "new",
        null,
        { timeout: TIMEOUT },
      )
      .catch(() => problems.push("update: never moved onto the new version"));
    await settle();
    if (loads !== 1) problems.push(`update: loaded ${loads} times, expected 1`);
    if ((await version()) !== "new") problems.push("update: went back to the old version");
    const saved = await page.evaluate((k) => localStorage.getItem(k), SHOTS_KEY);
    if (!saved?.includes("half written"))
      problems.push("update: a saved shot did not survive the update");
    await context.close();
  });
  publish((_file, body) => body);
  return problems;
}
