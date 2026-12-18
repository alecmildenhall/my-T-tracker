// src/components/TrendsView.tsx
// The Trends segment of the History tab: the charts, curated and few.
//
// Every chart leads with a full sentence and draws only what was answered —
// nothing is imputed, and an unanswered question is its own colour rather than
// being folded into "fine". The wording and layout were settled in an
// interactive prototype before any of this was built; the strings live in
// utils/trends.ts so they are pinned by unit tests.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { effectiveScheduleMode } from "../utils/schedule";
import { formatDateForDisplay, todayLocalISO } from "../utils/datetime";
import {
  availableRanges,
  effectiveRange,
  feltOff,
  offDaysHeadline,
  offDaysTally,
  shotsInRange,
  shotsLoggedSentence,
  timingHeadline,
  timingPoints,
  timingReadout,
  type TimingPoint,
  type TrendsRange,
} from "../utils/trends";
import { offDaysLabel, offDaysStrip } from "../utils/offDaysLabel";
import { OFF_DAYS_PATTERNS } from "../types/shot";
import { ShotDetailsSheet, type ShotField } from "./ShotDetailsSheet";

export type { ShotField } from "./ShotDetailsSheet";

interface TrendsViewProps {
  shots: ShotEntry[];
  profile: Partial<
    Pick<
      Profile,
      | "shotDays"
      | "intervalDays"
      | "scheduleMode"
      | "bleedingOn"
      | "bleedingName"
      | "crampingOn"
      | "crampingName"
    >
  >;
  /** Lifted to App, like History's filters: a trip to Home and back keeps it. */
  range: TrendsRange;
  onRangeChange: (range: TrendsRange) => void;
  /** Open the real log sheet on this shot, landing on `field` if given. */
  onEditShot: (
    shot: ShotEntry,
    field?: ShotField,
    /** Where the editor should hand focus back: "See this shot". */
    returnTo?: HTMLElement | null,
  ) => void;
  /** Pinned in tests; the real app asks the clock. */
  today?: string;
}

export const TrendsView: React.FC<TrendsViewProps> = ({
  shots,
  profile,
  range,
  onRangeChange,
  onEditShot,
  today = todayLocalISO(),
}) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const seeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const ranges = availableRanges(shots, today);
  const inForce = effectiveRange(range, shots, today);
  const inRange = shotsInRange(shots, inForce, today);
  const tracking = effectiveScheduleMode(profile) !== "none";
  const openShot = openId ? shots.find((s) => s.id === openId) ?? null : null;

  return (
    <div className="trends" ref={rootRef} tabIndex={-1}>
      {ranges.length > 0 && (
        <div className="trends__ranges" role="group" aria-label="Time range">
          {ranges.map((r) => (
            <button
              key={r.id}
              type="button"
              className="trends__range"
              aria-pressed={inForce === r.id}
              onClick={() => onRangeChange(r.id)}
            >
              {r.label}
            </button>
          ))}
          <button
            type="button"
            className="trends__range"
            aria-pressed={inForce === "all"}
            onClick={() => onRangeChange("all")}
          >
            All
          </button>
        </div>
      )}

      {shots.length === 0 ? (
        <section className="trends__card">
          <p className="trends__empty">
            No shots logged yet. Your first one shows up here.
          </p>
        </section>
      ) : (
        <>
          <section className="trends__card trends__card--count">
            <p className="trends__count">
              {shotsLoggedSentence(inRange.length, inForce)}
            </p>
          </section>
          {inRange.length === 0 ? (
            // Shots exist, just none this recent. Neither chart's own empty
            // line fits: both promise something a future shot will bring.
            <section className="trends__card">
              <p className="trends__empty">No shots in this time range.</p>
            </section>
          ) : tracking ? (
            <TimingCard
              shots={inRange}
              rolling={effectiveScheduleMode(profile) === "rolling"}
              totalShots={shots.length}
              today={today}
              onOpen={setOpenId}
              seeRef={seeRef}
            />
          ) : (
            <OffDaysCard shots={inRange} />
          )}
        </>
      )}

      {openShot && (
        <ShotDetailsSheet
          shot={openShot}
          shots={shots}
          today={today}
          profile={profile}
          returnFocusRef={seeRef}
          fallbackFocusRef={rootRef}
          onClose={() => setOpenId(null)}
          onEdit={(field) => {
            // The editor REPLACES this sheet rather than stacking on it, so
            // closing the editor lands back on the chart — which is where the
            // person was looking, and what Alec asked for.
            setOpenId(null);
            onEditShot(openShot, field, seeRef.current);
          }}
        />
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ timing */

const CHART_H = 170;
const GUTTER = 54; // room for the two-line axis labels
const PAD_R = 8;
const PAD_T = 12;
const PAD_B = 24;
const FALLBACK_W = 320; // jsdom has no layout

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

const DOT_FINE = "var(--accent)";
const DOT_OFF = "var(--felt-off)";
const DOT_UNANSWERED = "var(--not-answered)";

function dotColour(p: TimingPoint, keyed: boolean): string {
  if (!keyed) return DOT_FINE;
  const off = feltOff(p.shot);
  if (off === null) return DOT_UNANSWERED;
  return off ? DOT_OFF : DOT_FINE;
}

/** Tracks an element's width, for drawing an SVG in real pixels rather than a
 *  stretched viewBox — stretched text and dots read as a bug on a phone. */
function useWidth<T extends Element>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(FALLBACK_W);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const TimingCard: React.FC<{
  shots: ShotEntry[];
  rolling: boolean;
  totalShots: number;
  today: string;
  onOpen: (id: string) => void;
  seeRef: React.RefObject<HTMLButtonElement | null>;
}> = ({ shots, rolling, totalShots, today, onOpen, seeRef }) => {
  const points = timingPoints(shots);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const dragging = useRef(false);

  // A selection the range no longer shows is not a selection.
  const index = points.findIndex((p) => p.shot.id === selectedId);
  useEffect(() => {
    if (selectedId !== null && index === -1) setSelectedId(null);
  }, [selectedId, index]);

  if (points.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          {rolling && totalShots < 2
            ? "Shows up from your second shot, once there is one to count from."
            : "Shows up from the next shot you log."}
        </p>
      </section>
    );
  }

  const keyed = points.some((p) => feltOff(p.shot) !== null);
  const W = width;
  const ext = Math.max(3, ...points.map((p) => Math.abs(p.daysFrom)));
  const first = points[0].shot;
  const x0 = Math.min(at(first.date), at(first.plannedFor ?? first.date));
  const x1 = Math.max(at(today), at(points[points.length - 1].shot.date));
  const span = Math.max(x1 - x0, 7 * DAY);
  const plotW = W - GUTTER - PAD_R - 8;
  const X = (iso: string) => GUTTER + 8 + ((at(iso) - x0) / span) * plotW;
  const Y = (d: number) =>
    PAD_T + ((ext - d) / (2 * ext)) * (CHART_H - PAD_T - PAD_B);
  const r = Math.max(3, Math.min(6, (plotW / points.length) * 0.42));
  const sw = r < 4 ? 1.5 : 2;

  const selected = index >= 0 ? points[index] : null;
  const readout = (p: TimingPoint) =>
    `${formatDateForDisplay(p.shot.date, today)}: ${timingReadout(p)}.`;

  const pickAt = (clientX: number, el: Element) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = ((clientX - rect.left) * W) / rect.width;
    let best = points[0];
    let bestD = Infinity;
    for (const p of points) {
      const d = Math.abs(X(p.shot.date) - px);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    setSelectedId(best.shot.id);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = points.length - 1;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = index < 0 ? last : Math.max(0, index - 1);
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = index < 0 ? last : Math.min(last, index + 1);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    setSelectedId(points[next].shot.id);
  };

  // Month ticks, skipping any that would crowd the one before.
  const ticks: { x: number; label: string }[] = [];
  {
    const start = new Date(x0);
    let y = start.getUTCFullYear();
    let m = start.getUTCMonth();
    let lastX = -Infinity;
    for (;;) {
      const t = Date.UTC(y, m, 1);
      if (t > x1) break;
      if (t >= x0) {
        const x = GUTTER + 8 + ((t - x0) / span) * plotW;
        if (x - lastX >= 34) {
          ticks.push({ x, label: MONTHS[m] });
          lastX = x;
        }
      }
      m += 1;
      if (m === 12) {
        m = 0;
        y += 1;
      }
    }
  }

  // One far-off shot sets the scale for all of them, so the labels and
  // gridlines follow the scale rather than drawing one per day: a shot 20 days
  // out used to draw 41 lines and stack every label on the planned-day line.
  const step = ext <= 4 ? 2 : Math.ceil(ext / 2);
  const gridDays =
    ext <= 6
      ? Array.from({ length: 2 * ext + 1 }, (_, i) => i - ext)
      : [-2 * step, -step, 0, step, 2 * step].filter((d) => Math.abs(d) <= ext);
  const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

  const axisLabel = (d: number, a: string, b: string, strong: boolean) => (
    <text
      key={d}
      x={GUTTER - 6}
      y={Y(d) - 2}
      textAnchor="end"
      className={`trends__axis trends__axis--label${
        strong ? " trends__axis--strong" : ""
      }`}
    >
      <tspan x={GUTTER - 6}>{a}</tspan>
      <tspan x={GUTTER - 6} dy={12}>
        {b}
      </tspan>
    </text>
  );

  // The selected dot draws last, so its ring is never under a neighbour.
  const order = selected
    ? [...points.filter((p) => p !== selected), selected]
    : points;

  return (
    <section className="trends__card">
      <p className="trends__headline">{timingHeadline(points)}</p>
      {keyed && (
        <ul className="trends__key">
          <li>
            <span className="trends__swatch" style={{ background: DOT_FINE }} />
            Mood and energy felt fine before this shot
          </li>
          <li>
            <span className="trends__swatch" style={{ background: DOT_OFF }} />
            Mood or energy felt off before this shot
          </li>
          <li>
            <span
              className="trends__swatch"
              style={{ background: DOT_UNANSWERED }}
            />
            Not answered
          </li>
        </ul>
      )}
      <div ref={wrapRef} className="trends__plot">
        {/* A slider, because that is what scrubbing is: one value — which shot
            — moved along an axis. It gives arrow keys, Home and End a meaning
            assistive tech already announces, and its valuetext carries the same
            sentence the readout shows. */}
        <svg
          className="trends__chart"
          width={W}
          height={CHART_H}
          viewBox={`0 0 ${W} ${CHART_H}`}
          role="slider"
          tabIndex={0}
          aria-label="Shot timing. Use the arrow keys to move between shots."
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={selected ? index + 1 : points.length}
          aria-valuetext={
            selected ? readout(selected) : "No shot selected"
          }
          onKeyDown={onKeyDown}
          onPointerDown={(e) => {
            dragging.current = true;
            // Capture keeps the scrub alive when the finger strays off the
            // chart. Optional: jsdom has none, and a browser that refuses still
            // scrubs while the pointer stays on the chart.
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {
              /* capture refused; scrubbing still works on the chart itself */
            }
            pickAt(e.clientX, e.currentTarget);
          }}
          onPointerMove={(e) => {
            if (dragging.current) pickAt(e.clientX, e.currentTarget);
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
        >
          {gridDays.map((d) => (
            <line
              key={d}
              x1={GUTTER}
              x2={W - PAD_R}
              y1={Y(d)}
              y2={Y(d)}
              className={d === 0 ? "trends__grid trends__grid--zero" : "trends__grid"}
            />
          ))}
          {axisLabel(0, "Planned", "day", true)}
          {axisLabel(step, dayWord(step), "later", false)}
          {axisLabel(-step, dayWord(step), "earlier", false)}
          {ticks.map((t) => (
            <text
              key={t.x}
              x={t.x}
              y={CHART_H - 6}
              textAnchor="middle"
              className="trends__axis"
            >
              {t.label}
            </text>
          ))}
          {selected && (
            <line
              x1={X(selected.shot.date)}
              x2={X(selected.shot.date)}
              y1={PAD_T - 4}
              y2={CHART_H - PAD_B + 2}
              className="trends__cursor"
            />
          )}
          {order.map((p) => {
            const isSel = p === selected;
            const rr = isSel ? Math.max(r + 1.5, 5) : r;
            return (
              <circle
                key={p.shot.id}
                cx={X(p.shot.date)}
                cy={Y(Math.max(-ext, Math.min(ext, p.daysFrom)))}
                r={rr + sw / 2}
                fill={dotColour(p, keyed)}
                strokeWidth={sw}
                className={isSel ? "trends__dot trends__dot--on" : "trends__dot"}
              />
            );
          })}
        </svg>
      </div>
      <p className="trends__readout">
        {selected ? (
          <>
            <span>{readout(selected)}</span>{" "}
            <button
              ref={seeRef}
              type="button"
              className="link-button trends__see"
              onClick={() => onOpen(selected.shot.id)}
            >
              See this shot
            </button>
          </>
        ) : (
          <span className="trends__hint">
            Tap or drag along the chart to see a shot.
          </span>
        )}
      </p>
    </section>
  );
};

/* ---------------------------------------------------------------- off days */

const OFF_ROW_LABEL = offDaysLabel;

const OffDaysCard: React.FC<{ shots: ShotEntry[] }> = ({ shots }) => {
  const tally = offDaysTally(shots);
  if (tally.answered === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          Answer “Any days your mood or energy felt off?” when you log a shot,
          and this fills in.
        </p>
      </section>
    );
  }
  const max = Math.max(1, ...Object.values(tally.counts));
  return (
    <section className="trends__card">
      <p className="trends__headline">{offDaysHeadline(tally)}</p>
      <ul className="trends__rows">
        {OFF_DAYS_PATTERNS.map((p) => {
          const n = tally.counts[p];
          return (
            <li key={p} className="trends__row">
              <span className="trends__row-label">
                <span className="trends__strip" aria-hidden="true">
                  {offDaysStrip(p).map((on, i) => (
                    <i key={i} className={on ? "is-on" : undefined} />
                  ))}
                </span>
                {OFF_ROW_LABEL(p)}
              </span>
              <span className="trends__bar-track" aria-hidden="true">
                <span
                  className="trends__bar"
                  style={{ width: `${(n / max) * 100}%` }}
                />
              </span>
              <span className="trends__row-value">
                {n} {n === 1 ? "time" : "times"}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="trends__basis">
        {tally.answered} of {shots.length} shots answered.
      </p>
    </section>
  );
};
