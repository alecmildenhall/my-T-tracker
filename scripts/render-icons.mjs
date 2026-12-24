// Draws the home screen icons iPhone and Android need, as PNGs, from the drawings in
// public/icons/2/*.svg. Run `npm run icons` after changing a drawing and commit
// the results. Once a set has been published, put the next one in a new folder:
// Chrome never looks again at an icon address it already has. (Tests check their sizes and that the maskable ones have no
// transparent corners, not that they are up to date with the drawing.)
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const ICONS = new URL("../public/icons/2/", import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage();

for (const id of ["shot", "notebook", "lines"]) {
  const svg = await readFile(`${ICONS}${id}.svg`, "utf8");
  // iPhone rounds the corners itself, and Android cuts its own shape out of a
  // maskable icon, so for those the background has to run to the
  // edges. The drawings already sit inside the part it keeps.
  const square = svg.replace(' rx="22"', "");
  if (square === svg) throw new Error(`${id}.svg: no rounded background found`);
  for (const [name, size, art] of [
    ["180", 180, square],
    ["192", 192, svg],
    ["512", 512, svg],
    ["maskable-512", 512, square],
  ]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${art}`,
    );
    await page.screenshot({
      path: `${ICONS}${id}-${name}.png`,
      omitBackground: true,
    });
  }
}
await browser.close();
