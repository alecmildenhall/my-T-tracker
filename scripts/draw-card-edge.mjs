// Draws the cards' pencil edge (src/edges/*.svg) in each theme's
// --border-control, for each corner radius a card can have.
//
//   npm run edges
//
// The edge is a picture and not an SVG filter because a filter is worked out
// pixel by pixel again whenever a card changes size, which made turning a phone
// stutter. The browser cuts the picture into corners and sides (border-image in
// styles.css) and repeats the sides, so the line is still where a slice ends.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const PAD = 3; // room for the line to wander outside the card
const RADII = [18, 10]; // --radius-lg and --radius-md
const CORNER = 33; // PAD + 30: past the rounded part
const SIDE = 180; // the length that repeats
const INSET = PAD + 0.85; // the middle of a 1.7px line
const SIZE = 2 * CORNER + SIDE;
const SCALE = 4; // drawn large, so it stays sharp on a 3x phone screen

// Fixed bumps per side, so every run draws the same edge.
const wander = (seed) => (d) =>
  0.5 * Math.sin(0.07 * d + seed) +
  0.22 * Math.sin(0.17 * d + seed * 2.7) +
  0.08 * Math.sin(0.45 * d + seed * 4.1);

function pointAt(d, radius, straight, quarter) {
  const side = Math.min(3, Math.floor(d / (straight + quarter)));
  const along = d - side * (straight + quarter);
  let x, y, nx, ny; // for the top side, then turned into place
  if (along <= straight) {
    [x, y, nx, ny] = [INSET + radius + along, INSET, 0, -1];
  } else {
    const a = (along - straight) / radius;
    [nx, ny] = [Math.sin(a), -Math.cos(a)];
    [x, y] = [
      INSET + radius + straight + nx * radius,
      INSET + radius + ny * radius,
    ];
  }
  // Settle onto the straight line where a slice starts or ends.
  const cuts = [CORNER, SIZE - CORNER];
  const calm = Math.min(
    1,
    ...cuts.map((c) => (along <= straight ? Math.abs(x - c) / 12 : 1)),
  );
  const ease = calm * calm * (3 - 2 * calm);
  // And where each side hands over to the next, whose bumps are its own.
  const seam = Math.min(1, along / 10, (straight + quarter - along) / 10);
  const off = wander(side * 1.9 + 0.7)(along) * ease * seam;
  x += nx * off;
  y += ny * off;
  for (let i = 0; i < side; i++) [x, y] = [SIZE - y, x];
  return [x, y];
}

function draw(radius) {
  const straight = SIZE - 2 * (INSET + radius);
  const quarter = (Math.PI * radius) / 2;
  const points = [];
  const side = straight + quarter;
  // Closer together round the corners, which would show flat stretches. The
  // files stay under 4 KB, so Vite keeps them inside the stylesheet.
  for (let d = 0; d < 4 * side; d += d % side < straight - 2 ? 5 : 1.7)
    points.push(pointAt(d, radius, straight, quarter));
  return `M${points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
}

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const dir = new URL("../src/edges/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const theme of ["light", "dark"]) {
  const block = css.split(`:root[data-theme="${theme}"] {`)[1].split("}")[0];
  const color = block.match(/--border-control:\s*(#\w+)/)[1];
  for (const radius of RADII)
    writeFileSync(
      new URL(`${theme}-${radius}.svg`, dir),
      `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE * SCALE}" height="${SIZE * SCALE}" viewBox="0 0 ${SIZE} ${SIZE}"><path d="${draw(radius)}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linejoin="round"/></svg>\n`,
    );
}
