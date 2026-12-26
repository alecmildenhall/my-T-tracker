// src/components/TrendsStrips.tsx
// Bleeding and cramping as strips of bars on the charts' shared time axis, and
// the callout text every chart shares.
//
// One strip per field, each with its own levels (Spotting/Light/Heavy;
// Mild/Moderate/Severe) and its own month labels, so it reads as the same time
// frame as the chart above it (Alec, 2026-12-18). Unanswered and None both draw
// nothing — but the stored value stays `undefined`, never imputed as "none".
import React from "react";
import type { ShotEntry } from "../types/shot";
import type { OptionalFieldDef } from "../utils/optionalFields";
import { fieldLevel, stripLabel } from "../utils/trendsFields";
import {
  STRIP_AXIS,
  STRIP_GAP,
  STRIP_LABEL,
  STRIP_PLOT,
  STRIP_TOP_UNLABELLED,
} from "./trendsChart";

/** A bar rounded at its data end, square at the baseline. A thin bar is a
 *  plain rect: a 2px radius on a 2px bar is a pill, not a bar. */
const Bar: React.FC<{
  x: number;
  base: number;
  w: number;
  h: number;
  className: string;
  level: number;
  selected: boolean;
  thin: boolean;
}> = ({ x, base, w, h, className, level, selected, thin }) => {
  const data = {
    "data-bar": "",
    "data-level": String(level),
    "data-selected": selected ? "true" : "false",
  };
  if (thin || w < 4) {
    return <rect x={x} y={base - h} width={w} height={h} className={className} {...data} />;
  }
  const r = 2;
  const y = base - h;
  return (
    <path
      d={`M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`}
      className={className}
      {...data}
    />
  );
};

export const StripRows: React.FC<{
  fields: readonly OptionalFieldDef[];
  /** In draw order, one per column; `xs[i]` is where shot `i` sits. */
  shots: readonly ShotEntry[];
  xs: readonly number[];
  width: number;
  gutter: number;
  padRight: number;
  ticks: readonly { x: number; label: string }[];
  cursorX: number | null;
  selectedId: string | null;
  /** An empty chart labels each strip with its name. A drawn one doesn't: a
   *  sentence above the strip names it. */
  labelled: boolean;
}> = ({ fields, shots, xs, width, gutter, padRight, ticks, cursorX, selectedId, labelled }) => {
  const gap = xs.length > 1 ? (xs[xs.length - 1] - xs[0]) / (xs.length - 1) : 20;
  // Crowded (two years of weekly shots on a phone): thin square lines.
  const thin = gap * 0.7 < 3;
  const bw = thin ? Math.max(1.2, gap * 0.7) : Math.min(8, gap * 0.6);
  const step = STRIP_PLOT / 3;
  // The marked bar draws last, so a day's other bar never covers it.
  const picked = shots.findIndex((s) => s.id === selectedId);
  const order = [...shots.keys()].filter((i) => i !== picked);
  if (picked >= 0) order.push(picked);
  return (
    <>
      {fields.map((f, k) => {
        const top = k * (STRIP_LABEL + STRIP_PLOT + STRIP_AXIS + STRIP_GAP);
        const plotTop = top + (labelled ? STRIP_LABEL : STRIP_TOP_UNLABELLED);
        const base = plotTop + STRIP_PLOT;
        return (
          <g key={f.id} data-strip={f.id}>
            {labelled && (
              <text x={0} y={top + 12} className="trends__strip-label">
                {stripLabel(f)}
              </text>
            )}
            {[1, 2, 3].map((lv) => (
              <g key={lv}>
                <line
                  x1={gutter}
                  x2={width - padRight}
                  y1={base - lv * step + 0.5}
                  y2={base - lv * step + 0.5}
                  className="trends__grid"
                />
                <text
                  x={gutter - 4}
                  y={base - lv * step + 4}
                  textAnchor="end"
                  className="trends__axis"
                >
                  {f.answers[lv].label}
                </text>
              </g>
            ))}
            <line
              x1={gutter}
              x2={width - padRight}
              y1={base + 0.5}
              y2={base + 0.5}
              className="trends__baseline"
            />
            {cursorX !== null && (
              // Per strip, so it never crosses a strip's label or month row.
              <line
                x1={cursorX}
                x2={cursorX}
                y1={plotTop - 2}
                y2={base + 2}
                className="trends__cursor"
              />
            )}
            {order.map((i) => {
              const s = shots[i];
              const lv = fieldLevel(s, f);
              if (lv === null || lv === 0) return null;
              const selected = s.id === selectedId;
              return (
                <Bar
                  key={s.id}
                  x={xs[i] - bw / 2}
                  base={base}
                  w={bw}
                  h={lv * step}
                  level={lv}
                  selected={selected}
                  thin={thin}
                  className={`trends__fieldbar trends__fieldbar--${f.id}${
                    selected && !thin ? " trends__fieldbar--on" : ""
                  }`}
                />
              );
            })}
            {ticks.map((t) => (
              <text
                key={t.x}
                x={t.x}
                y={base + 14}
                textAnchor="middle"
                className="trends__axis"
              >
                {t.label}
              </text>
            ))}
          </g>
        );
      })}
    </>
  );
};

/** A chart callout with its leading date ("Nov 5:") in bold and the rest
 *  plain, so the date stands out of the paragraph (Alec, 2026-12-18). */
export const ReadoutText: React.FC<{ text: string }> = ({ text }) => {
  const i = text.indexOf(": ");
  if (i <= 0) return <>{text}</>;
  return (
    <>
      <strong className="trends__readout-date">{text.slice(0, i + 1)}</strong>
      {text.slice(i + 1)}
    </>
  );
};
