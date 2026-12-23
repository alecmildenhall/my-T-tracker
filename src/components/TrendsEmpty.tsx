// src/components/TrendsEmpty.tsx
// The chart that a Trends card is waiting to draw, with nothing on it: the real
// axes and labels, so a new user can see what an answer would fill in. Never
// made-up marks, which would read as their own shots (Alec, 2026-12-23).
// Decoration for the sentence beside it, so it is hidden from assistive tech.
import React from "react";
import type { ShotEntry } from "../types/shot";
import type { OptionalFieldDef } from "../utils/optionalFields";
import { EMPTY_ANSWER_LABELS } from "../utils/trendsFields";
import { DAY, at, monthTicks, stripsHeight, useWidth } from "./trendsChart";
import { StripRows } from "./TrendsStrips";

const GUTTER = 54;
const PAD_R = 8;
const PAD_T = 14;
const PLOT_H = 84;
const AXIS_H = 24;

/** Where the months fall, on the shots' own dates, like the drawn charts. */
function timeAxis(shots: readonly ShotEntry[], today: string, width: number) {
  const dates = shots.map((s) => at(s.date)).filter(Number.isFinite);
  const x0 = dates[0] ?? at(today);
  const x1 = Math.max(at(today), dates[dates.length - 1] ?? at(today));
  const span = Math.max(x1 - x0, 7 * DAY);
  const plotW = width - GUTTER - PAD_R - 8;
  return monthTicks(x0, x1, (t) => GUTTER + 8 + ((t - x0) / span) * plotW);
}

interface OverTime {
  shots: readonly ShotEntry[];
  today: string;
}

const EmptyLines: React.FC<
  OverTime & {
    /** Two short lines each, top to bottom; the middle one is the baseline
     *  when `strong`. */
    rows: { label: [string, string]; strong?: boolean }[];
  }
> = ({ shots, today, rows }) => {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = PAD_T + PLOT_H + AXIS_H;
  const Y = (i: number) => PAD_T + (i / (rows.length - 1)) * PLOT_H;
  return (
    <div ref={ref} className="trends__emptychart" aria-hidden="true" data-testid="empty-chart">
      <svg className="trends__svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {rows.map(({ label, strong }, i) => (
          <g key={label.join(" ")}>
            <line
              x1={GUTTER}
              x2={W - PAD_R}
              y1={Y(i)}
              y2={Y(i)}
              className={strong ? "trends__grid trends__grid--zero" : "trends__grid"}
            />
            <text
              y={Y(i) - 2}
              textAnchor="end"
              className={`trends__axis${strong ? " trends__axis--strong" : ""}`}
            >
              <tspan x={GUTTER - 6}>{label[0]}</tspan>
              <tspan x={GUTTER - 6} dy={12}>
                {label[1]}
              </tspan>
            </text>
          </g>
        ))}
        {timeAxis(shots, today, W).map((t) => (
          <text key={t.x} x={t.x} y={H - 4} textAnchor="middle" className="trends__axis">
            {t.label}
          </text>
        ))}
      </svg>
    </div>
  );
};

export const EmptyTimingChart: React.FC<OverTime> = (props) => (
  <EmptyLines
    {...props}
    rows={[
      { label: ["Days", "later"] },
      { label: ["Planned", "day"], strong: true },
      { label: ["Days", "earlier"] },
    ]}
  />
);

export const EmptyDoseChart: React.FC<OverTime> = (props) => (
  <EmptyLines
    {...props}
    rows={[{ label: ["Higher", "dose"] }, { label: ["Lower", "dose"] }]}
  />
);

export const EmptyFieldsChart: React.FC<
  OverTime & { fields: readonly OptionalFieldDef[] }
> = ({ shots, today, fields }) => {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = stripsHeight(fields.length);
  return (
    <div ref={ref} className="trends__emptychart" aria-hidden="true" data-testid="empty-chart">
      <svg className="trends__svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <StripRows
          fields={fields}
          shots={[]}
          xs={[]}
          width={W}
          gutter={GUTTER}
          padRight={PAD_R}
          ticks={timeAxis(shots, today, W)}
          cursorX={null}
          selectedId={null}
          labelled
        />
      </svg>
    </div>
  );
};

const Scale: React.FC = () => (
  <div className="sitebars__axis">
    <span>All shots</span>
    <span>Half</span>
    <span>No shots</span>
  </div>
);

export const EmptyOffDaysChart: React.FC = () => (
  <div
    className="trends__emptychart sitebars sitebars--answers sitebars--empty"
    aria-hidden="true"
    data-testid="empty-chart"
  >
    <Scale />
    <div className="sitebars__plot">
      {EMPTY_ANSWER_LABELS.map((label) => (
        <div key={label} className="sitebars__group">
          <span className="sitebars__bars">
            <span className="sitebars__slot sitebars__slot--wide" />
          </span>
          <span className="sitebars__label">{label}</span>
        </div>
      ))}
    </div>
  </div>
);
