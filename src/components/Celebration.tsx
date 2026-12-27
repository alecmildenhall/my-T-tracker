// src/components/Celebration.tsx
//
// The one moment a milestone gets (Alec picked "Mix" from the prototype,
// 2026-12-26). The wavy line under the greeting draws itself and leaves a few
// pencil stars, and a whole year adds scraps of cut paper. Then it is gone and
// the message stays. Decoration only: the words are there from the first frame,
// it takes no taps, and it is hidden from screen readers. The motion is in
// styles.css, under "A milestone's celebration".
import React from "react";

// Stars as a pencil leaves them: one stroke, not quite closed.
const STAR =
  "M10 2.2 12.3 7.6 18 8.1 13.7 12 15 17.7 10.1 14.8 5 17.6 6.3 11.9 2.1 8 7.8 7.5 10.4 1.8";
const SPARK = "M10 2.5v4.6M10 13v4.4M2.6 10h4.5M13 10.1h4.4";

/** How far along the line (%), how far under it (px), size, turn, color, shape. */
const STARS: [number, number, number, number, string, string][] = [
  [6, 5, 15, -12, "gold", STAR],
  [23, 11, 12, 10, "brick", SPARK],
  [40, 4, 17, 14, "blue", STAR],
  [58, 11, 13, -8, "gold", SPARK],
  [74, 5, 15, 8, "brick", STAR],
  [93, 7, 18, -14, "gold", STAR],
];

/** Goes inside the title, under its line. Each star appears as the line passes. */
export const PencilStars: React.FC = () => (
  <span className="cheer-stars" aria-hidden="true">
    {STARS.map(([x, y, size, turn, color, d]) => (
      <svg
        key={x}
        viewBox="0 0 20 20"
        width={size}
        height={size}
        focusable="false"
        style={
          {
            left: `calc(${x}% - ${size / 2}px)`,
            top: y,
            color: `var(--cheer-${color})`,
            "--turn": `${turn}deg`,
            "--wait": `${100 + x * 9}ms`,
          } as React.CSSProperties
        }
      >
        <path d={d} />
      </svg>
    ))}
  </span>
);

const SCRAPS = 44;
const COLORS = ["teal", "gold", "brick", "blue"];
const SHAPES = [
  "polygon(6% 0, 100% 9%, 92% 100%, 0 90%)",
  "polygon(0 12%, 94% 0, 100% 88%, 9% 100%)",
  "polygon(50% 0, 100% 92%, 0 100%)",
];

/** Looks random and is the same every time, so a check can rely on it. */
function scatter(i: number, k: number): number {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Lands between `from` and `to`. */
const between = (i: number, k: number, from: number, to: number) =>
  Math.round(from + scatter(i, k) * (to - from));

/** Scraps of cut paper, let go from the top of the page. */
export const PaperScraps: React.FC = () => (
  <div className="cheer-scraps" aria-hidden="true">
    {Array.from({ length: SCRAPS }, (_, i) => {
      const size = between(i, 1, 7, 13);
      return (
        <i
          key={i}
          className="cheer-scrap"
          style={
            {
              left: `${((i + scatter(i, 2)) / SCRAPS) * 100}%`,
              animationDelay: `${between(i, 3, 0, 600)}ms`,
              // With the wait, always over before the stars are, which is when
              // all of it is taken away.
              animationDuration: `${between(i, 4, 2000, 2800)}ms`,
              "--fall": `${between(i, 5, 300, 560)}px`,
              "--drift": `${between(i, 6, -45, 45)}px`,
            } as React.CSSProperties
          }
        >
          <b
            style={
              {
                width: size,
                height: i % 3 === 0 ? size : size * 1.5,
                background: `var(--cheer-${COLORS[i % COLORS.length]})`,
                clipPath: SHAPES[i % SHAPES.length],
                animationDuration: `${between(i, 8, 650, 1150)}ms`,
                "--spin": `${between(i, 7, -250, 250)}deg`,
              } as React.CSSProperties
            }
          />
        </i>
      );
    })}
  </div>
);
