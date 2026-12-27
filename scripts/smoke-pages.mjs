// Opens the built app the way GitHub Pages serves it, in a real browser, and
// fails if anything it needs does not load.
//
//   node scripts/smoke-pages.mjs            serve ./dist under BASE_PATH locally
//   node scripts/smoke-pages.mjs <url>      check a live deploy instead
//
// Pages serves the app from the root of its own domain, and would serve it from
// a sub-path (/my-T-tracker/) without one. A build made for the wrong one still
// works on `npm run dev`, and then 404s every script, stylesheet, font and icon
// once it is deployed. So this does not inspect the build's config, which is a
// stand-in for the question (CLAUDE.md, "ask the real question"): it LOADS the
// page and records every request that failed.
//
// The local server deliberately has no fallback. `vite preview` answers a
// missing file with index.html and a 200, which is exactly the masking this
// check exists to rule out; Pages answers it with a 404, and so does this.
//
// It also checks the parts that make it an app: that Chrome would install it,
// that it opens and saves with the network off, that a new version takes over,
// that large text fits, that the tab bar never hides the control you have tabbed
// to, and that a shot's card fits a very small phone (scripts/smoke-pwa.mjs). And
// that forms stay in view while you type in them (scripts/smoke-typing.mjs), and
// that the page above the log form stays as it was (scripts/smoke-sheet.mjs). And that a
// milestone's celebration plays once and clears up (scripts/smoke-celebration.mjs).
//
// With a URL, it also checks the live page is the build in ./dist, so a deploy
// that "succeeded" but still serves the previous version fails.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";
import {
  checkCrashFix,
  checkFirstInstallRetry,
  checkHardReload,
  checkInstallable,
  checkIPhone,
  checkKeyboard,
  checkLargeText,
  checkMixedPublish,
  checkOffline,
  checkRotation,
  checkTabs,
  checkTwoTabs,
  checkUpdate,
  checkUpdateAnyway,
} from "./smoke-pwa.mjs";
import { checkCelebration } from "./smoke-celebration.mjs";
import { checkGlass } from "./smoke-glass.mjs";
import { checkSheet } from "./smoke-sheet.mjs";
import { checkTyping } from "./smoke-typing.mjs";

const DIST = new URL("../dist/", import.meta.url).pathname;
const BASE = process.env.BASE_PATH ?? "/";
const liveUrl = process.argv[2];

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

// Set by the update check: serves the same build dressed up as a newer one.
let asNewVersion = (_file, body) => body;

function serveDist() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!path.startsWith(BASE)) {
      res.writeHead(404).end();
      return;
    }
    let file = normalize(join(DIST, path.slice(BASE.length)));
    if (!file.startsWith(DIST)) {
      res.writeHead(404).end();
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      const body = asNewVersion(file.slice(DIST.length), await readFile(file));
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server)),
  );
}

// The hashed asset names the local build points at. Identical names mean the
// live page is this build.
async function assetNames(html) {
  return [...html.matchAll(/assets\/[\w.-]+\.(?:js|css)/g)]
    .map((m) => m[0])
    .sort();
}

const problems = [];
let server;
let url = liveUrl;
if (!url) {
  server = await serveDist();
  url = `http://127.0.0.1:${server.address().port}${BASE}`;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (r) =>
    problems.push(`failed ${r.url()} (${r.failure()?.errorText})`),
  );
  page.on("pageerror", (e) => problems.push(`script error: ${e.message}`));

  const res = await page.goto(url, { waitUntil: "networkidle" });
  if (!res || !res.ok()) problems.push(`page itself: ${res?.status()}`);

  // The app rendered Home, rather than a blank page with a 200.
  try {
    await page
      .getByRole("button", { name: "Log a shot" })
      .waitFor({ timeout: 10_000 });
  } catch {
    problems.push('Home did not render (no "Log a shot" button)');
  }

  // The fonts and icons are not all fetched on load (an app icon is only
  // fetched when someone adds the app to a home screen), so fetch every file
  // the page points at and check each one really arrives.
  const refs = await page.evaluate(() =>
    [...document.querySelectorAll("link[href], script[src]")].map(
      (el) => el.href || el.src,
    ),
  );
  for (const ref of refs) {
    const r = await page.request.get(ref);
    if (!r.ok()) problems.push(`${r.status()} ${ref}`);
  }
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].map((f) => `${f.family} ${f.status}`);
  });
  for (const f of fonts) if (f.endsWith("error")) problems.push(`font ${f}`);

  if (liveUrl) {
    const live = await assetNames(await (await page.request.get(url)).text());
    const built = await assetNames(await readFile(join(DIST, "index.html"), "utf8"));
    if (built.length === 0 || live.join() !== built.join()) {
      problems.push(
        `live page is not this build: serves [${live}], built [${built}]`,
      );
    }
  }

  problems.push(...(await checkInstallable(url)));
  problems.push(...(await checkIPhone(browser, url)));
  problems.push(...(await checkLargeText(browser, url)));
  problems.push(...(await checkKeyboard(browser, url)));
  problems.push(...(await checkRotation(browser, url)));
  problems.push(...(await checkTabs(browser, url)));
  problems.push(...(await checkSheet(browser, url)));
  problems.push(...(await checkGlass(browser, url)));
  problems.push(...(await checkCelebration(browser, url)));
  problems.push(...(await checkTyping(browser, url)));
  problems.push(...(await checkOffline(browser, url)));
  if (!liveUrl) {
    // Local only: it needs a server that can publish a second version.
    const publish = (change) => (asNewVersion = change);
    problems.push(...(await checkUpdate(browser, url, publish)));
    problems.push(...(await checkUpdateAnyway(browser, url, publish)));
    problems.push(...(await checkTwoTabs(browser, url, publish)));
    problems.push(...(await checkHardReload(browser, url, publish)));
    problems.push(...(await checkMixedPublish(browser, url, publish)));
    problems.push(...(await checkFirstInstallRetry(browser, url, publish)));
    problems.push(...(await checkCrashFix(browser, url, publish)));
  }
} finally {
  await browser.close();
  server?.close();
}

if (problems.length) {
  console.error(`Smoke check FAILED for ${url}:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`Smoke check passed for ${url}`);
