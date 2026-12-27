// A milestone's celebration (src/components/Celebration.tsx), played for real:
// that it never moves or widens the page, lets a tap through, ends by itself
// with every scrap of paper already gone, and plays only once. The unit tests
// have no layout and no animations, so none of it shows there.
//
// Returns a list of problems, empty when all is well.

const PROFILE_KEY = "hrt-shot-tracker:v1:profile";
const SCREENS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1200, height: 700 },
];

/** `years` ago today, as the app stores it. Never past the 28th, so it is a real
 *  date in any year, and still well inside the two weeks. */
const seedStart = ([key, years]) => {
  if (localStorage.getItem(key)) return;
  const d = new Date();
  const date = `${d.getFullYear() - years}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d.getDate(), 28)).padStart(2, "0")}`;
  localStorage.setItem(key, JSON.stringify({ startDate: date, firstRunDone: true }));
};
const pageSize = () => [
  document.documentElement.scrollWidth,
  document.documentElement.scrollHeight,
];
const parts = (page) => page.locator(".cheer-stars svg, .cheer-scrap").count();

export async function checkCelebration(browser, url) {
  const results = await Promise.all([
    ...SCREENS.map((viewport) => playsOnce(browser, url, viewport)),
    letsTapsThrough(browser, url),
    holdsStill(browser, url),
  ]);
  return results.flat();
}

async function open(browser, url, options, run) {
  const problems = [];
  const context = await browser.newContext(options);
  try {
    await context.addInitScript(seedStart, [PROFILE_KEY, 2]);
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    await run(page, (what) => problems.push(`celebration: ${what}`));
  } catch (e) {
    problems.push(`celebration: ${String(e.message ?? e).split("\n")[0]}`);
  } finally {
    await context.close();
  }
  return problems;
}

function playsOnce(browser, url, viewport) {
  const at = `at ${viewport.width}px`;
  return open(browser, url, { viewport }, async (page, problem) => {
    await page.locator(".cheer-scrap").first().waitFor({ state: "attached", timeout: 10_000 });
    const during = await page.evaluate(pageSize);
    // What is still showing in the last frames before it is taken away.
    const last = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const began = performance.now();
          let seen = 1;
          const look = () => {
            const scraps = [...document.querySelectorAll(".cheer-scrap")];
            if (scraps.length === 0) return resolve(seen);
            if (performance.now() - began > 8000) return reject(new Error("never ended"));
            seen = Math.max(...scraps.map((s) => Number(getComputedStyle(s).opacity)));
            requestAnimationFrame(look);
          };
          look();
        }),
    );
    if (last > 0.1) problem(`paper vanished in mid-air ${at}`);
    if ((await parts(page)) > 0) problem(`something was left behind ${at}`);
    const after = await page.evaluate(pageSize);
    if (String(during) !== String(after))
      problem(`it changed the page's size ${at}: ${during} while playing, ${after} after`);
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(1200);
    if ((await parts(page)) > 0) problem(`it played a second time ${at}`);
  });
}

function letsTapsThrough(browser, url) {
  return open(browser, url, { viewport: SCREENS[1] }, async (page, problem) => {
    await page.locator(".cheer-scrap").first().waitFor({ state: "attached", timeout: 10_000 });
    // Straight at the button's middle, wherever the paper is.
    const box = await page.locator(".log-cta").boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.getByRole("dialog").waitFor({ timeout: 1500 }).catch(() =>
      problem("a tap on Log a shot didn't get through"),
    );
  });
}

function holdsStill(browser, url) {
  const options = { viewport: SCREENS[1], reducedMotion: "reduce" };
  return open(browser, url, options, async (page, problem) => {
    await page.locator(".cheer-stars svg").first().waitFor({ state: "attached", timeout: 10_000 });
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.animationName?.startsWith("cheer"))
        .filter((a) =>
          a.effect.getKeyframes().some((k) => "transform" in k || "clipPath" in k),
        )
        .map((a) => a.animationName),
    );
    if (moving.length > 0) problem(`it moves with reduced motion on: ${moving}`);
    await page.locator(".cheer-stars svg").first().waitFor({ state: "detached", timeout: 8000 });
  });
}
