// src/components/TrendsDoseCard.tsx
// Dose over time: a plain line, broken where a shot has no dose, with those
// shots on their own "Dose not entered" lane so they can be scrubbed to and
// filled in from "See this shot".
import React from "react";
import type { ShotEntry } from "../types/shot";
import { doseHeadline, doseReadout } from "../utils/trendsSites";
import {
  DAY,
  at,
  monthTicks,
  pickNearestDot,
  useScrub,
  useWidth,
} from "./trendsChart";
import type { OpenShot } from "./TrendsView";
import { useRef } from "react";
import { PinLane } from "./TrendsPin";
import { EmptyDoseChart } from "./TrendsEmpty";
import { groupReadout, groupsBySpot, useDismiss } from "./trendsCallout";
import { doseGroup } from "../utils/trendsGroup";

const GUTTER = 64;
const PAD_R = 10;
const PAD_T = 14;
const LANE_H = 44; // the "Dose not entered" lane, when there is one
const PLOT_H = 112;
const AXIS_H = 22;
const MIN_LABEL_GAP = 14;

const hasDose = (s: ShotEntry): s is ShotEntry & { doseMg: number } =>
  typeof s.doseMg === "number";

export const DoseCard: React.FC<{
  shots: ShotEntry[];
  today: string;
  onOpen: OpenShot;
}> = ({ shots, today, onOpen }) => {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const { index, props: scrubProps, select, clear } = useScrub(shots.map((s) => s.id));
  const cardRef = useRef<HTMLElement | null>(null);
  useDismiss(cardRef, index >= 0, clear);

  const headline = doseHeadline(shots, today);
  if (headline === null) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          A chart of your dose over time appears here once you add the dose when
          you log a shot.
        </p>
        <EmptyDoseChart shots={shots} today={today} />
      </section>
    );
  }

  const W = width;
  const missing = shots.some((s) => !hasDose(s));
  const H = PAD_T + PLOT_H + (missing ? LANE_H : 0) + AXIS_H;
  const dosed = shots.filter(hasDose);
  const values = [...new Set(dosed.map((s) => s.doseMg))].sort((a, b) => a - b);
  const lo = values[0];
  const hi = values[values.length - 1];
  const pad = Math.max((hi - lo) * 0.2, Math.abs(hi) * 0.1, 1);
  const yLo = lo - pad;
  const yHi = hi + pad;
  const Y = (v: number) => PAD_T + ((yHi - v) / (yHi - yLo)) * PLOT_H;
  const laneY = PAD_T + PLOT_H + LANE_H / 2;

  const x0 = at(shots[0].date);
  const x1 = Math.max(at(today), at(shots[shots.length - 1].date));
  const span = Math.max(x1 - x0, 7 * DAY);
  const plotW = W - GUTTER - PAD_R - 8;
  const X = (iso: string) => GUTTER + 8 + ((at(iso) - x0) / span) * plotW;
  const xs = shots.map((s) => X(s.date));
  const ys = shots.map((s) => (hasDose(s) ? Y(s.doseMg) : laneY));
  const ticks = monthTicks(x0, x1, (t) => GUTTER + 8 + ((t - x0) / span) * plotW);

  // A label for each dose used, dropping any that would overprint another —
  // several close doses would otherwise stack into a smear. The current dose
  // is placed first so it is never the one dropped: a 0.5 mg line left
  // unlabelled beside "0 mg" read as zero.
  const current = dosed[dosed.length - 1].doseMg;
  const labelled: number[] = [];
  for (const v of [current, ...values.filter((x) => x !== current)]) {
    if (labelled.every((u) => Math.abs(Y(u) - Y(v)) >= MIN_LABEL_GAP)) {
      labelled.push(v);
    }
  }

  // The line breaks at a shot with no dose rather than bridging it.
  let path = "";
  let pen = false;
  // Each unbroken run of dosed shots. A run whose shots all share one day and
  // one dose (a lone shot, or a split dose) has a line with no length, so its
  // shots are marked with a dot instead.
  const runs: (ShotEntry & { doseMg: number })[][] = [];
  for (const s of shots) {
    if (hasDose(s)) {
      if (!pen) runs.push([]);
      runs[runs.length - 1].push(s);
      // A step: the dose holds until the shot that changed it.
      path += pen ? `H${X(s.date)}V${Y(s.doseMg)}` : `M${X(s.date)},${Y(s.doseMg)}`;
      pen = true;
    } else {
      pen = false;
    }
  }

  const lineless = new Set(
    runs
      .filter((run) =>
        run.every((s) => s.date === run[0].date && s.doseMg === run[0].doseMg),
      )
      .flat()
      .map((s) => s.id),
  );

  const selected = index >= 0 ? shots[index] : null;
  const groups = groupsBySpot(
    shots.map((s) => s.id),
    xs,
    ys,
    (at) => doseGroup(at.map((i) => shots[i]), shots, today),
    // The row's shot becomes the picked one, so an edit that moves it to a spot
    // of its own comes back to it and not to its twin.
    (id, el) => {
      select(id);
      onOpen(id, el);
    },
  );

  // The picked shot draws last, so its ring is never under a same-day twin.
  const order = selected
    ? [...shots.filter((s) => s !== selected), selected]
    : shots;
  const r = Math.max(2.5, Math.min(4, (plotW / shots.length) * 0.35));

  return (
    <section className="trends__card" ref={cardRef}>
      <p className="trends__headline">{headline}</p>
      <PinLane
        W={W}
        testId="dose-callout"
        hint="Tap or drag along the chart to see the dose of a particular shot."
        reserve={{
          texts: shots.filter((_, i) => !groups[i]).map((s) => doseReadout(s, today)),
          groups: [...new Set(groups)].filter((g) => g !== undefined),
          see: true,
        }}
        pick={
          selected && {
            cx: X(selected.date),
            text: doseReadout(selected, today),
            group: groups[index],
            onOpen: (el) => onOpen(selected.id, el),
          }
        }
      />
      <div ref={wrapRef} className="trends__plot trends__plot--laned">
        <svg
          className="trends__chart"
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          {...scrubProps((clientX, el, clientY) =>
            pickNearestDot(xs, ys, W, H, clientX, clientY, el),
          )}
          aria-label="Dose at each shot. Use the arrow keys to move between shots."
          aria-valuemin={1}
          aria-valuemax={shots.length}
          aria-valuenow={selected ? index + 1 : shots.length}
          aria-valuetext={
            !selected
              ? "No shot selected"
              : groups[index]
                ? groupReadout(groups[index], selected.id)
                : doseReadout(selected, today)
          }
        >
          {values.map((v) => (
            <line key={v} x1={GUTTER} x2={W - PAD_R} y1={Y(v)} y2={Y(v)} className="trends__grid" />
          ))}
          {labelled.map((v) => (
            <text key={v} x={GUTTER - 6} y={Y(v) + 4} textAnchor="end" className="trends__axis trends__axis--label">
              {v} mg
            </text>
          ))}
          {missing && (
            <>
              <line
                x1={GUTTER}
                x2={W - PAD_R}
                y1={PAD_T + PLOT_H + 6}
                y2={PAD_T + PLOT_H + 6}
                className="trends__grid"
              />
              <text x={GUTTER - 6} y={laneY - 2} textAnchor="end" className="trends__axis trends__axis--label">
                <tspan x={GUTTER - 6}>Dose not</tspan>
                <tspan x={GUTTER - 6} dy={12}>entered</tspan>
              </text>
            </>
          )}
          {ticks.map((t) => (
            <text key={t.x} x={t.x} y={H - 6} textAnchor="middle" className="trends__axis">
              {t.label}
            </text>
          ))}
          {selected && (
            <line
              x1={X(selected.date)}
              x2={X(selected.date)}
              y1={PAD_T - 6}
              y2={H - AXIS_H + 2}
              className="trends__cursor"
            />
          )}
          <path d={path} className="dose__line" />
          {order.map((s) => {
            const on = s === selected;
            // Only the picked shot gets a dot: a dot per shot crowds a busy
            // line. The exception is a dosed shot with no line to sit on.
            return hasDose(s) ? (
              (on || lineless.has(s.id)) && <circle
                key={s.id}
                cx={X(s.date)}
                cy={Y(s.doseMg)}
                r={on ? r + 2.5 : r}
                className={on ? "dose__dot trends__dot--on" : "dose__dot"}
              />
            ) : (
              <circle
                key={s.id}
                cx={X(s.date)}
                cy={laneY}
                r={on ? r + 3 : r + 1.5}
                className={on ? "dose__gap trends__dot--on" : "dose__gap"}
              />
            );
          })}
        </svg>
      </div>
    </section>
  );
};
