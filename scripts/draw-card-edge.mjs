// Draws the cards' pencil edge (src/edges/*.png) in each theme's
// --border-control, for each corner radius a card can have.
//
//   npm run edges
//
// The edge is a picture and not an SVG filter because a filter is worked out
// pixel by pixel again whenever a card changes size, which made turning a phone
// stutter. And it is pixels and not an SVG because Safari draws an SVG again for
// every repeat of a side, which made Trends slow to turn and slow to open
// (measured in WebKit, 2026-12-24). The browser cuts the picture into corners
// and sides (border-image in styles.css) and stretches the sides to fit, so the
// line is still where a slice ends. It doesn't repeat them, because an iPhone can
// leave a white line where two repeats meet (seen by Alec, 2026-12-25).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { chromium } from "playwright";

const PAD = 3; // room for the line to wander outside the card
// Each corner radius, and how long its sides are drawn: about as long as they
// are on a phone, so stretching them barely changes the bumps.
const EDGES = [
  { radius: 18, side: 300 }, // --radius-lg: cards
  { radius: 10, side: 180 }, // --radius-md: shot rows, which are shorter
];
const CORNER = 33; // PAD + 30: past the rounded part
const INSET = PAD + 0.85; // the middle of a 1.7px line
const SCALE = 3; // one picture pixel per pixel of a 3x phone screen

// Fixed bumps per side, so every run draws the same edge.
const wander = (seed) => (d) =>
  0.5 * Math.sin(0.07 * d + seed) +
  0.22 * Math.sin(0.17 * d + seed * 2.7) +
  0.08 * Math.sin(0.45 * d + seed * 4.1);

function pointAt(d, size, radius, straight, quarter) {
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
  const cuts = [CORNER, size - CORNER];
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
  for (let i = 0; i < side; i++) [x, y] = [size - y, x];
  return [x, y];
}

function draw(size, radius) {
  const straight = size - 2 * (INSET + radius);
  const quarter = (Math.PI * radius) / 2;
  const points = [];
  const side = straight + quarter;
  // Closer together round the corners, which would show flat stretches.
  for (let d = 0; d < 4 * side; d += d % side < straight - 2 ? 5 : 1.7)
    points.push(pointAt(d, size, radius, straight, quarter));
  return `M${points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;
}

// One color at 16 strengths, which keeps a file to a few KB.
function png(size, strengths, color) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([4, 3], 8); // 4 bits a pixel, looked up in a palette
  const row = 1 + Math.ceil(size / 2);
  const rows = Buffer.alloc(row * size);
  strengths.forEach((a, i) => {
    const x = i % size;
    const level = Math.round(a / 17);
    rows[Math.floor(i / size) * row + 1 + (x >> 1)] |= x % 2 ? level : level << 4;
  });
  const levels = Array.from({ length: 16 }, (_, i) => i);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from(color.slice(1).repeat(16), "hex")),
    chunk("tRNS", Buffer.from(levels.map((i) => i * 17))),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
/** How strongly the line covers each pixel, 0 to 255. */
const strengthsOf = (path, size) =>
  page.evaluate(
    ({ path, size, scale }) => {
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.lineWidth = 1.7;
      ctx.lineJoin = "round";
      ctx.stroke(new Path2D(path));
      const { data } = ctx.getImageData(0, 0, size, size);
      return Array.from({ length: size * size }, (_, i) => data[i * 4 + 3]);
    },
    { path, size, scale: SCALE },
  );

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const dir = new URL("../src/edges/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const theme of ["light", "dark"]) {
  const block = css.split(`:root[data-theme="${theme}"] {`)[1].split("}")[0];
  const color = block.match(/--border-control:\s*(#\w+)/)[1];
  for (const { radius, side } of EDGES) {
    const size = 2 * CORNER + side;
    const strengths = await strengthsOf(draw(size, radius), size * SCALE);
    writeFileSync(
      new URL(`${theme}-${radius}.png`, dir),
      png(size * SCALE, strengths, color),
    );
  }
}
await browser.close();
