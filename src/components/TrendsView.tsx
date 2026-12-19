// src/components/TrendsView.tsx
// The Trends segment of the History tab: the charts, curated and few.
//
// Every chart leads with a full sentence and draws only what was answered —
// nothing is imputed, and an unanswered question is its own colour rather than
// being folded into "fine". The wording and layout were settled in an
// interactive prototype before any of this was built; the strings live in
// utils/trends.ts so they are pinned by unit tests.
import React, { useRef, useState } from "react";
import type { OffDaysPattern, ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { effectiveScheduleMode } from "../utils/schedule";
import { todayLocalISO } from "../utils/datetime";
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
  type TimingPoint,
  type TrendsRange,
} from "../utils/trends";
import {
  answeredFields,
  fieldsReadout,
  offDaysSegments,
  timingReadoutFull,
  waitingLine,
  emptyFieldsLine,
} from "../utils/trendsFields";
import { fieldsOn, type OptionalFieldDef } from "../utils/optionalFields";
import { ShotDetailsSheet, type ShotField } from "./ShotDetailsSheet";
import {
  DAY,
  at,
  monthTicks,
  pickNearest,
  stripsHeight,
  useScrub,
  useWidth,
} from "./trendsChart";
import { ReadoutText, StripRows } from "./TrendsStrips";
import { SiteCompareCard } from "./TrendsSiteCards";
import { DoseCard } from "./TrendsDoseCard";

/** Open a shot's sheet; `from` is the "See this shot" button that asked, so
 *  focus can go back to it. Several cards have one. */
export type OpenShot = (id: string, from: HTMLButtonElement) => void;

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
      | "crampingOn"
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

/**
 * With nothing logged, one card for the whole page names the charts a first
 * shot starts, rather than a stack of empty cards. Only charts this person
 * would actually get: timing needs a rhythm, and an optional field only while
 * it is on.
 */
function noShotsSentence(
  tracking: boolean,
  fields: readonly OptionalFieldDef[],
): string {
  // Each chart is named by what it shows, not by its subject (Alec,
  // 2026-12-18). With a rhythm the optional fields are strips under the
  // timing dots, so they join the mood list; without one they get a card.
  const names = fields.map((f) => f.name.toLowerCase());
  const listed = (a: string[]) =>
    a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0];
  const charts = tracking
    ? [
        `how your shot timing correlates with your ${
          names.length ? listed(["mood", "energy", ...names]) : "mood and energy"
        }`,
      ]
    : [
        "when your mood or energy feels off between shots",
        ...(names.length
          ? [`how your ${listed(names)} ${names.length > 1 ? "change" : "changes"} from shot to shot`]
          : []),
      ];
  charts.push("which shot sites have the most pain and soreness");
  return `Charts showing ${charts.join(", ")}, and how your dose changes over time appear here once you log your first shot.`;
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
  // Whichever "See this shot" opened the sheet, so closing it returns there.
  const seeRef = useRef<HTMLButtonElement | null>(null);
  const openShotFrom: OpenShot = (id, from) => {
    seeRef.current = from;
    setOpenId(id);
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const ranges = availableRanges(shots, today);
  const inForce = effectiveRange(range, shots, today);
  const inRange = shotsInRange(shots, inForce, today);
  const tracking = effectiveScheduleMode(profile) !== "none";
  // Off hides a field everywhere, answers and all: only the fields switched
  // on are drawn or read out.
  const onFields = fieldsOn(profile);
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
            {noShotsSentence(tracking, onFields)}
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
            <>
              <TimingCard
                shots={inRange}
                allShots={shots}
                fields={onFields}
                rolling={effectiveScheduleMode(profile) === "rolling"}
                totalShots={shots.length}
                today={today}
                onOpen={openShotFrom}
              />
              {/* Under the timing chart, so a rhythm tracker also sees WHEN
                  the off days fell — the one thing the dots can't say. */}
              <OffDaysCard shots={inRange} tracking />
            </>
          ) : (
            <>
              <OffDaysCard shots={inRange} tracking={false} />
              <FieldsCard
                shots={inRange}
                allShots={shots}
                fields={onFields}
                today={today}
                onOpen={openShotFrom}
              />
            </>
          )}
          {inRange.length > 0 && (
            <>
              <SiteCompareCard shots={inRange} />
              <DoseCard shots={inRange} today={today} onOpen={openShotFrom} />
            </>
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
          onEdit={(field, target) => {
            // The editor REPLACES this sheet rather than stacking on it, so
            // closing the editor lands back on the chart — which is where the
            // person was looking, and what Alec asked for.
            setOpenId(null);
            onEditShot(target ?? openShot, field, seeRef.current);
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
/** Space between the dots and the strips under them. */
const STRIPS_GAP = 6;

const DOT_FINE = "var(--accent)";
const DOT_OFF = "var(--felt-off)";
const DOT_UNANSWERED = "var(--not-answered)";

function dotColour(p: TimingPoint, keyed: boolean): string {
  if (!keyed) return DOT_FINE;
  const off = feltOff(p.shot);
  if (off === null) return DOT_UNANSWERED;
  return off ? DOT_OFF : DOT_FINE;
}

const TimingCard: React.FC<{
  shots: ShotEntry[];
  /** Every shot logged, for "the days since your previous shot", which may
   *  be older than the range in view. */
  allShots: readonly ShotEntry[];
  /** The opt-in fields switched on. */
  fields: readonly OptionalFieldDef[];
  rolling: boolean;
  totalShots: number;
  today: string;
  onOpen: OpenShot;
}> = ({ shots, allShots, fields, rolling, totalShots, today, onOpen }) => {
  const points = timingPoints(shots);
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const { index, props: scrubProps } = useScrub(points.map((p) => p.shot.id));

  if (points.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          {rolling && totalShots < 2
            ? "A chart of how close each shot was to its planned day appears here once you log your second shot."
            : "A chart of how close each shot was to its planned day appears here from the next shot you log."}
        </p>
      </section>
    );
  }

  const pointShots = points.map((p) => p.shot);
  // A field with no answer among these dots gets no strip of empty lines,
  // just a short line saying it fills in.
  const strips = answeredFields(pointShots, fields);
  const waiting = fields.filter((f) => !strips.includes(f));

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
    timingReadoutFull(p, fields, allShots, today);

  const xs = points.map((p) => X(p.shot.date));
  const ticks = monthTicks(x0, x1, (t) => GUTTER + 8 + ((t - x0) / span) * plotW);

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
  const stripsH = stripsHeight(strips.length);

  return (
    <section className="trends__card">
      {/* The picked shot's paragraph takes the headline's place, in the same
          grid cell, so your finger never covers it and nothing below moves.
          The key stays put: a legend never disappears (Alec, 2026-12-18). */}
      <div className="trends__swap">
        <div
          className={selected ? "trends__swap-item is-away" : "trends__swap-item"}
          aria-hidden={selected ? true : undefined}
        >
          <p className="trends__headline">{timingHeadline(points)}</p>
          <p className="trends__hint-line">
            <span className="trends__hint">
              Tap or drag along the chart to see a shot.
            </span>
          </p>
        </div>
        <div
          className={selected ? "trends__swap-item" : "trends__swap-item is-away"}
          aria-live="polite"
        >
          {selected && (
            <p className="trends__readout trends__readout--top" data-testid="timing-readout">
              <ReadoutText text={readout(selected)} />
            </p>
          )}
        </div>
      </div>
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
            Shot logged without mood or energy
          </li>
        </ul>
      )}
      <div ref={wrapRef} className="trends__plot">
        {/* A slider, because that is what scrubbing is: one value — which shot
            — moved along an axis. It gives arrow keys, Home and End a meaning
            assistive tech already announces, and its valuetext carries the same
            sentence the readout shows. ONE slider round the dots and the strips
            under them, so a drag along either moves the same cursor. */}
        <div
          className="trends__chart"
          {...scrubProps((clientX, el) => pickNearest(xs, W, clientX, el))}
          aria-label="Shot timing. Use the arrow keys to move between shots."
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={selected ? index + 1 : points.length}
          aria-valuetext={selected ? readout(selected) : "No shot selected"}
        >
          <svg
            className="trends__svg"
            width={W}
            height={CHART_H}
            viewBox={`0 0 ${W} ${CHART_H}`}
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
          {strips.length > 0 && (
            <svg
              className="trends__svg"
              style={{ marginTop: STRIPS_GAP }}
              width={W}
              height={stripsH}
              viewBox={`0 0 ${W} ${stripsH}`}
            >
              <StripRows
                fields={strips}
                shots={pointShots}
                xs={xs}
                width={W}
                gutter={GUTTER}
                padRight={PAD_R}
                ticks={ticks}
                cursorX={selected ? X(selected.shot.date) : null}
                selectedId={selected ? selected.shot.id : null}
                tracking
              />
            </svg>
          )}
        </div>
      </div>
      {/* Hints under a chart match the site chart's: small and muted. */}
      {!keyed && (
        <p className="trends__basis">
          Answer “Any days your mood or energy felt off?” when you log a shot to
          see how your shot timing correlates with your mood and energy.
        </p>
      )}
      {waiting.length > 0 && <p className="trends__basis">{waitingLine(waiting)}</p>}
      {/* Reserved, so picking a shot doesn't push the cards below down. */}
      <p className="trends__see-slot">
        {selected && (
          <button
            type="button"
            className="link-button trends__see"
            onClick={(e) => onOpen(selected.shot.id, e.currentTarget)}
          >
            See this shot
          </button>
        )}
      </p>
    </section>
  );
};

/* ---------------------------------------------------------------- off days */

/**
 * When mood or energy felt off, as one thin bar split by answer with the
 * counts listed under it — the same size for two weeks or two years of data.
 * Only answers given; with a rhythm, "felt fine" is left out (the dots show
 * it) and so is the whole card when nothing was off. Without one, this is the
 * only place mood shows, so "Felt fine" stays.
 */
const OffDaysCard: React.FC<{ shots: ShotEntry[]; tracking: boolean }> = ({
  shots,
  tracking,
}) => {
  const [picked, setPicked] = useState<OffDaysPattern | null>(null);
  const tally = offDaysTally(shots);
  const segments = offDaysSegments(tally, !tracking);
  if (tracking && segments.length === 0) return null;
  if (tally.answered === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          A chart of when your mood or energy felt off between shots appears
          here once you answer “Any days your mood or energy felt off?” when you
          log a shot.
        </p>
      </section>
    );
  }
  const total = tally.answered;
  const of = (n: number) => `${n} of ${total} ${total === 1 ? "shot" : "shots"}`;
  const sel = segments.find((s) => s.pattern === picked) ?? null;
  return (
    <section className="trends__card">
      <p className="trends__headline">{offDaysHeadline(tally)}</p>
      {segments.length > 0 && (
        <>
          {/* The same columns, scale and tap readout as the site chart. */}
          <div className="sitebars sitebars--answers">
            <div className="sitebars__axis" aria-hidden="true">
              <span>All shots</span>
              <span>Half</span>
              <span>No shots</span>
            </div>
            <div className="sitebars__plot">
              {segments.map((s) => {
                const on = picked === s.pattern;
                return (
                  <div key={s.pattern} className="sitebars__group">
                    <div className="sitebars__bars">
                      <button
                        type="button"
                        data-answer={s.pattern}
                        data-tone={s.tone}
                        className={`sitebars__bar sitebars__bar--wide sitebars__bar--${s.tone}${
                          on ? " is-selected" : ""
                        }`}
                        aria-pressed={on}
                        aria-label={`${s.label}: ${of(s.count)}`}
                        style={{ "--h": `${(s.count / total) * 100}%` } as React.CSSProperties}
                        onClick={() => setPicked(on ? null : s.pattern)}
                      />
                    </div>
                    <span className="sitebars__label">{s.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="trends__readout">
            {sel ? (
              <span>
                <ReadoutText text={`${sel.label}: ${of(sel.count)}.`} />
              </span>
            ) : (
              <span className="trends__hint">Tap a bar to see its count.</span>
            )}
          </p>
        </>
      )}
    </section>
  );
};

/* ------------------------------------------------- fields, without a rhythm */

const FIELDS_PAD_T = 4;

/**
 * Bleeding and cramping by shot, for someone not tracking a rhythm: the same
 * strips as under the timing dots, one column per shot, on a card of their own.
 */
const FieldsCard: React.FC<{
  shots: ShotEntry[];
  allShots: readonly ShotEntry[];
  fields: readonly OptionalFieldDef[];
  today: string;
  onOpen: OpenShot;
}> = ({ shots, allShots, fields, today, onOpen }) => {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const { index, props: scrubProps } = useScrub(shots.map((s) => s.id));
  if (fields.length === 0 || shots.length === 0) return null;
  const strips = answeredFields(shots, fields);
  const waiting = fields.filter((f) => !strips.includes(f));
  if (strips.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">{emptyFieldsLine(waiting)}</p>
      </section>
    );
  }

  const W = width;
  const x0 = at(shots[0].date);
  const x1 = Math.max(at(today), at(shots[shots.length - 1].date));
  const span = Math.max(x1 - x0, 7 * DAY);
  const plotW = W - GUTTER - PAD_R - 8;
  const X = (iso: string) => GUTTER + 8 + ((at(iso) - x0) / span) * plotW;
  const xs = shots.map((s) => X(s.date));
  const ticks = monthTicks(x0, x1, (t) => GUTTER + 8 + ((t - x0) / span) * plotW);
  const H = stripsHeight(strips.length) + FIELDS_PAD_T;
  const selected = index >= 0 ? shots[index] : null;
  const readout = (s: ShotEntry) => fieldsReadout(s, strips, allShots, today);
  const names = strips
    .map((f, i) => (i === 0 ? f.name : f.name.toLowerCase()))
    .join(" and ");

  return (
    <section className="trends__card">
      <div ref={wrapRef} className="trends__plot">
        <svg
          className="trends__chart"
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          {...scrubProps((clientX, el) => pickNearest(xs, W, clientX, el))}
          aria-label={`${names} by shot. Use the arrow keys to move between shots.`}
          aria-valuemin={1}
          aria-valuemax={shots.length}
          aria-valuenow={selected ? index + 1 : shots.length}
          aria-valuetext={selected ? readout(selected) : "No shot selected"}
        >
          <g transform={`translate(0 ${FIELDS_PAD_T})`}>
            <StripRows
              fields={strips}
              shots={shots}
              xs={xs}
              width={W}
              gutter={GUTTER}
              padRight={PAD_R}
              ticks={ticks}
              cursorX={selected ? X(selected.date) : null}
              selectedId={selected ? selected.id : null}
              tracking={false}
            />
          </g>
        </svg>
      </div>
      {waiting.length > 0 && <p className="trends__basis">{waitingLine(waiting)}</p>}
      <p className="trends__readout" data-testid="fields-readout">
        {selected ? (
          <>
            <span>
              <ReadoutText text={readout(selected)} />
            </span>{" "}
            <button
              type="button"
              className="link-button trends__see"
              onClick={(e) => onOpen(selected.id, e.currentTarget)}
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
