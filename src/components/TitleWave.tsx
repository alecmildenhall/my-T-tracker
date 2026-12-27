// src/components/TitleWave.tsx
//
// The hand-drawn wavy line under a page title (Home's greeting, Settings),
// from the redesign Alec approved. It runs the full width of the title's text
// and stops where the text ends, keeping its natural wave spacing rather than
// squeezing waves to fit (Alec found the squeezed version "way too dense").
//
// The wrapper is inline-block, so its width is the title's; the line is drawn
// longer than any title and clipped there. Decoration only: aria-hidden.
import React from "react";

// One continuous wave, slightly uneven so it reads as drawn by hand. 16px
// half-waves, about 980px long: past the page at its widest, since a long
// greeting in large text can fill it.
const WAVE =
  "M2 5c6-4 10 2 16-1 " +
  Array.from(
    { length: 60 },
    (_, i) => ["s10-3 16 0", "10 3 16 0", "s10-2.6 16 .3", "10 3.2 16-.3"][i % 4],
  ).join(" ");

export const TitleWave: React.FC<{
  show?: boolean;
  /** The line draws itself, for a milestone. */
  drawing?: boolean;
  children: React.ReactNode;
}> = ({
  show = true,
  drawing = false,
  children,
}) => (
  <div className={`title-wave${show ? "" : " title-wave--off"}`}>
    {children}
    {show && (
      <svg
        className={`title-wave__line${drawing ? " title-wave__line--drawn" : ""}`}
        height="8"
        aria-hidden="true"
        focusable="false"
      >
        <path d={WAVE} />
      </svg>
    )}
  </div>
);
