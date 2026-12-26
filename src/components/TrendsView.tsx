// src/components/TrendsView.tsx
// The Trends segment of the History tab: the charts, curated and few.
//
// Every chart leads with a full sentence and draws only what was answered —
// nothing is imputed, and an unanswered question is its own colour rather than
// being folded into "fine". The wording and layout were settled in an
// interactive prototype before any of this was built; the strings live in
// utils/trends.ts so they are pinned by unit tests.
import React, { useEffect, useRef, useState } from "react";
import type { OffDaysPattern, ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { effectiveScheduleMode } from "../utils/schedule";
import { planEarlierShots } from "../utils/earlierShots";
import { handOffFocus } from "../utils/focus";
import { todayLocalISO } from "../utils/datetime";
import {
  availableRanges,
  countOfShots,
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
  fieldLevel,
  fieldSummary,
  fieldsCallout,
  offDaysSegments,
  timingCallout,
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
  pickNearestDot,
  unlabelledStripHeight,
  useCardPick,
  useScrub,
  useWidth,
  type HeldPick,
} from "./trendsChart";
import { StripRows } from "./TrendsStrips";
import { PinLane } from "./TrendsPin";
import { fieldGroup, timingGroup } from "../utils/trendsGroup";
import { groupReadout, groupsBySpot, useDismiss, restAbove, BAR_HINT, sliderUnder, useLane } from "./trendsCallout";
import { SiteCompareCard } from "./TrendsSiteCards";
import { DoseCard } from "./TrendsDoseCard";
import { EmptyFieldsChart, EmptyOffDaysChart, EmptyTimingChart } from "./TrendsEmpty";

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
  /** Takes them to the schedule question in Settings. */
  onSetSchedule?: () => void;
  /** Saves the shots with planned days added to earlier ones, and the date the
   *  weeks were counted from. False when the phone refused to. */
  onAddEarlierShots?: () => boolean;
  /** Pinned in tests; the real app asks the clock. */
  today?: string;
}

/**
 * With nothing logged, one card for the whole page says charts appear, rather
 * than a stack of empty cards. One sentence for everyone, saying what the
 * charts are for rather than listing them (Alec, 2026-12-19): the list was
 * long, and the charts explain themselves once there are shots.
 */
const NO_SHOTS_SENTENCE =
  "Once you log your first shot, charts here help you spot patterns in how your T shots make you feel and how they feel to take.";

export const TrendsView: React.FC<TrendsViewProps> = ({
  shots,
  profile,
  range,
  onRangeChange,
  onEditShot,
  onSetSchedule,
  onAddEarlierShots,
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
  // Shots logged before there was a schedule: they can have a planned day too.
  const earlier = tracking ? planEarlierShots(shots, profile, today).size : 0;
  // The button that adds them goes with the empty card, so the chart that takes
  // its place takes its focus.
  const justAddedEarlier = useRef(false);
  useEffect(() => {
    if (!justAddedEarlier.current) return;
    justAddedEarlier.current = false;
    handOffFocus(
      rootRef.current?.querySelector<HTMLElement>('[role="slider"]'),
      rootRef,
    );
  }, [shots]);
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
            {NO_SHOTS_SENTENCE}
          </p>
        </section>
      ) : (
        <>
          <p className="trends__count">
            {shotsLoggedSentence(inRange.length, inForce)}
          </p>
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
                fields={onFields}
                rolling={effectiveScheduleMode(profile) === "rolling"}
                totalShots={shots.length}
                today={today}
                onOpen={openShotFrom}
                earlier={onAddEarlierShots ? earlier : 0}
                onAddEarlier={() => {
                  justAddedEarlier.current = onAddEarlierShots?.() ?? false;
                }}
              />
              {/* Under the timing chart, so a rhythm tracker also sees WHEN
                  the off days fell — the one thing the dots can't say. */}
              <OffDaysCard shots={inRange} tracking />
            </>
          ) : (
            <>
              {/* Only for someone who never answered. "I'd rather not track
                  this" is an answer, and isn't asked again. */}
              {onSetSchedule && profile.scheduleMode !== "none" && (
                <section className="trends__card">
                  <p className="trends__empty">
                    A chart of which shots were early or late, and if your mood
                    or energy felt off around them, appears here once you set
                    your shot schedule.
                  </p>
                  <EmptyTimingChart shots={inRange} today={today} />
                  <button
                    type="button"
                    className="primary-button trends__action"
                    onClick={onSetSchedule}
                  >
                    Set your shot schedule
                  </button>
                </section>
              )}
              <OffDaysCard shots={inRange} tracking={false} />
              <FieldsCard
                shots={inRange}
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
            // A row of a two-shot callout may be gone after the edit, when the
            // two stop sharing a spot, so focus goes to its chart instead.
            const from = seeRef.current;
            const chart = from?.matches(".pin__row") ? sliderUnder(from) : null;
            onEditShot(target ?? openShot, field, chart ?? from);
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

/** Says "drag" without "along the chart": a card can hold several. */
const SHOT_HINT = "Tap or drag to see a particular shot.";

const DOT_FINE = "var(--chart-fine)";
const DOT_OFF = "var(--felt-off)";
const DOT_UNANSWERED = "var(--not-answered)";

/** Dots smaller than this sit close enough to touch: a year or more on a phone. */
const CROWDED = 3;

/**
 * One shot on the chart. Shape says how mood and energy felt as well as color,
 * for anyone who can't tell the colors apart: a dot is fine, a diamond is off,
 * a ring was never answered.
 *
 * Each has an edge the color of the card, so neighbors stay separate. When they
 * are crowded that edge cut the ones beside it into slivers, so only a diamond
 * keeps one, and a diamond stops shrinking, since it is the one to look for.
 */
const Mark: React.FC<{
  felt: "fine" | "off" | "unanswered";
  x: number;
  y: number;
  r: number;
  picked: boolean;
}> = ({ felt, x, y, r, picked }) => {
  const crowded = r < CROWDED && !picked;
  const edge = r < 4 ? 1.5 : 2;
  const className = picked ? "trends__dot trends__dot--on" : "trends__dot";
  if (felt === "off") {
    const line = crowded ? 0.8 : edge;
    const half = Math.max(r, CROWDED - 0.1) + line / 2;
    return (
      <rect
        x={x - half}
        y={y - half}
        width={2 * half}
        height={2 * half}
        rx={0.8}
        transform={`rotate(45 ${x} ${y})`}
        fill={DOT_OFF}
        strokeWidth={line}
        className={className}
      />
    );
  }
  const dot = (
    <circle
      cx={x}
      cy={y}
      r={crowded ? r : r + edge / 2}
      fill={felt === "fine" ? DOT_FINE : "var(--bg-card)"}
      strokeWidth={crowded ? 0 : edge}
      className={className}
    />
  );
  if (felt === "fine") return dot;
  const line = Math.min(2.2, r * 0.55);
  return (
    <>
      {dot}
      <circle
        cx={x}
        cy={y}
        r={r - line / 2}
        fill="none"
        stroke={DOT_UNANSWERED}
        strokeWidth={line}
        className="trends__ring"
      />
    </>
  );
};

const TimingCard: React.FC<{
  shots: ShotEntry[];
  /** The opt-in fields switched on. */
  fields: readonly OptionalFieldDef[];
  rolling: boolean;
  totalShots: number;
  today: string;
  onOpen: OpenShot;
  /** How many earlier shots could have a planned day but do not. */
  earlier: number;
  onAddEarlier: () => void;
}> = ({ shots, fields, rolling, totalShots, today, onOpen, earlier, onAddEarlier }) => {
  const points = timingPoints(shots);
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const pointShots = points.map((p) => p.shot);
  // A field with no answer among these dots gets no strip of empty lines,
  // just a short line saying it fills in.
  const strips = answeredFields(pointShots, fields);
  const pick = useCardPick(["timing", ...strips.map((f) => f.id)]);
  const { index, props: scrubProps, select } = useScrub(
    pointShots.map((s) => s.id),
    pick.of("timing"),
    pick.id,
  );
  const cardRef = useRef<HTMLElement | null>(null);
  useDismiss(cardRef, pick.id !== null, pick.clear);

  if (points.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          {rolling && totalShots < 2
            ? "A chart of how close each shot was to its planned day appears here once you log your second shot."
            : "A chart of how close each shot was to its planned day appears here from the next shot you log."}
        </p>
        <EmptyTimingChart shots={shots} today={today} />
        {earlier > 0 && (
          <>
            <p className="trends__empty">
              If you were on this schedule before, your{" "}
              {earlier === 1 ? "earlier shot" : `${earlier} earlier shots`} can
              show here too.
            </p>
            <button
              type="button"
              className="primary-button trends__action"
              onClick={onAddEarlier}
            >
              {earlier === 1 ? "Add my earlier shot" : "Add my earlier shots"}
            </button>
          </>
        )}
      </section>
    );
  }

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
  const r = Math.max(2, Math.min(6, (plotW / points.length) * 0.42));

  const selected = index >= 0 ? points[index] : null;
  // Tapped here or in a chart below: either way a line marks the shot.
  const marked = pointShots.find((s) => s.id === pick.id);
  const callout = (p: TimingPoint) => timingCallout(p, today);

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

  const ys = points.map((p) => Y(p.daysFrom));
  const groups = groupsBySpot(
    points.map((p) => p.shot.id),
    xs,
    ys,
    (at) => timingGroup(at.map((i) => points[i]), shots, today),
    // The row's shot becomes the picked one, so an edit that moves it to a spot
    // of its own comes back to it and not to its twin.
    (id, el) => {
      select(id);
      onOpen(id, el);
    },
  );

  const readout = (p: TimingPoint) => {
    const group = groups[points.indexOf(p)];
    return group ? groupReadout(group, p.shot.id) : callout(p);
  };

  // Answered marks draw over unanswered ones: a day's second shot is never
  // asked about mood, and its ring would hide the first one's color. Off draws
  // over fine, so a crowded chart never buries it.
  const answered = (p: TimingPoint) => feltOff(p.shot) !== null;
  // The ringed dot draws last, so its ring is never under a neighbour. Where
  // shots share the spot, that is the answered one, whichever was picked.
  const ringed =
    selected && !answered(selected)
      ? (points.find((p, i) => groups[i] && groups[i] === groups[index] && answered(p)) ??
        selected)
      : selected;
  const order = [
    ...points.filter((p) => p !== ringed && !answered(p)),
    ...points.filter((p) => p !== ringed && feltOff(p.shot) === false),
    ...points.filter((p) => p !== ringed && feltOff(p.shot) === true),
    ...(ringed ? [ringed] : []),
  ];

  return (
    <section className="trends__card" ref={cardRef}>
      <p className="trends__headline">{timingHeadline(points)}</p>
      {keyed && (
        <ul className="trends__key">
          <li>
            <span className="trends__swatch" style={{ background: DOT_FINE }} />
            Mood and energy felt fine before this shot
          </li>
          <li>
            <span
              className="trends__swatch trends__swatch--diamond"
              style={{ background: DOT_OFF }}
            />
            Mood or energy felt off before this shot
          </li>
          <li>
            <span
              className="trends__swatch trends__swatch--ring"
              style={{ borderColor: DOT_UNANSWERED }}
            />
            Mood and energy weren&apos;t answered for this shot
          </li>
        </ul>
      )}
      <PinLane
        W={W}
        testId="timing-callout"
        hint={SHOT_HINT}
        reserve={{
          texts: points.filter((_, i) => !groups[i]).map(callout),
          groups: [...new Set(groups)].filter((g) => g !== undefined),
          see: true,
        }}
        pick={
          selected && {
            cx: X(selected.shot.date),
            text: callout(selected),
            group: groups[index],
            onOpen: (el) => onOpen(selected.shot.id, el),
          }
        }
      />
      <div ref={wrapRef} className="trends__plot trends__plot--laned">
        {/* A slider, because that is what scrubbing is: one value — which shot
            — moved along an axis. It gives arrow keys, Home and End a meaning
            assistive tech already announces, and its valuetext carries the same
            sentence the callout shows. */}
        <div
          className="trends__chart"
          {...scrubProps((clientX, el, clientY) =>
            pickNearestDot(xs, ys, W, CHART_H, clientX, clientY, el),
          )}
          aria-label="Shot timing. Use the arrow keys to move between shots."
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={selected ? index + 1 : points.length}
          aria-valuetext={
            selected
              ? readout(selected)
              : "No shot selected"
          }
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
            {marked && (
              <line
                x1={X(marked.date)}
                x2={X(marked.date)}
                y1={PAD_T - 4}
                y2={CHART_H - PAD_B + 2}
                className="trends__cursor"
              />
            )}
            {order.map((p) => {
              const isSel = p === ringed;
              const off = keyed ? feltOff(p.shot) : false;
              return (
                <Mark
                  key={p.shot.id}
                  felt={off === null ? "unanswered" : off ? "off" : "fine"}
                  x={X(p.shot.date)}
                  y={Y(p.daysFrom)}
                  r={isSel ? Math.max(r + 1.5, 5) : r}
                  picked={isSel}
                />
              );
            })}
          </svg>
        </div>
      </div>
      {strips.map((f) => (
        <FieldChart
          key={f.id}
          field={f}
          shots={pointShots}
          all={shots}
          xs={xs}
          width={W}
          ticks={ticks}
          today={today}
          held={pick.of(f.id)}
          markedId={pick.id}
          onOpen={onOpen}
          summaryClass="trends__part"
        />
      ))}
      {/* Hints under a chart match the site chart's: small and muted. */}
      {!keyed && (
        <p className="trends__basis">
          Answer “Any days your mood or energy felt off?” when you log a shot to
          see how your shot timing correlates with your mood and energy.
        </p>
      )}
      {waiting.length > 0 && <p className="trends__basis">{waitingLine(waiting)}</p>}
    </section>
  );
};

/* ---------------------------------------------------------------- off days */

/**
 * When mood or energy felt off, as one thin bar split by answer with the
 * counts listed under it — the same size for two weeks or two years of data.
 * Only off answers are columns, with or without a rhythm: "Felt fine" is
 * left out (Alec, 2026-12-19), so the chart is the same for everyone. With a
 * rhythm the whole card goes when nothing was off.
 */
const OffDaysCard: React.FC<{ shots: ShotEntry[]; tracking: boolean }> = ({
  shots,
  tracking,
}) => {
  const [picked, setPicked] = useState<OffDaysPattern | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const [laneW, attachLane, laneRef] = useLane();
  useDismiss(cardRef, picked !== null, () => setPicked(null));
  const tally = offDaysTally(shots);
  const segments = offDaysSegments(tally);
  if (tracking && segments.length === 0) return null;
  if (tally.answered === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          A chart of when your mood or energy felt off between shots appears
          here once you answer “Any days your mood or energy felt off?” when you
          log a shot.
        </p>
        <EmptyOffDaysChart />
      </section>
    );
  }
  const total = tally.answered;
  const of = (n: number) => countOfShots(n, total);
  const text = (x: { label: string; count: number }) => `${x.label}: ${of(x.count)}.`;
  const sel = segments.find((s) => s.pattern === picked) ?? null;
  return (
    <section className="trends__card" ref={cardRef}>
      <p className="trends__headline">{offDaysHeadline(tally)}</p>
      {segments.length > 0 && (
        <>
          <PinLane
            laneRef={attachLane}
            W={laneW}
            testId="offdays-callout"
            hint={BAR_HINT}
            reserve={{ texts: segments.map(text), chart: () => cardRef.current }}
            pick={
              sel && {
                cx: 0,
                anchor: () =>
                  cardRef.current?.querySelector(".sitebars__group.is-selected .sitebars__bar") ?? null,
                text: text(sel),
                rest: (left, w, h) =>
                  restAbove(
                    laneRef.current,
                    cardRef.current,
                    [...(cardRef.current?.querySelectorAll(".sitebars__bar.is-selected") ?? [])],
                    left,
                    w,
                    h,
                  ),
              }
            }
          />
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
                  <button
                    key={s.pattern}
                    type="button"
                    data-answer={s.pattern}
                    className={`sitebars__group sitebars__group--tap${on ? " is-selected" : ""}`}
                    aria-pressed={on}
                    aria-label={`${s.label}: ${of(s.count)}`}
                    onClick={() => setPicked(s.pattern)}
                  >
                    <span className="sitebars__bars" aria-hidden="true">
                      <span
                        data-tone={s.tone}
                        className={`sitebars__bar sitebars__bar--wide sitebars__bar--${s.tone}${
                          on ? " is-selected" : ""
                        }`}
                        style={{ "--h": `${(s.count / total) * 100}%` } as React.CSSProperties}
                      />
                    </span>
                    <span className="sitebars__label" aria-hidden="true">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

/* --------------------------------------------------- bleeding and cramping */

/**
 * Bleeding or cramping by shot: its sentence, its own room for a callout, and
 * its bars, a slider of their own. It used to share one with the timing dots
 * above it, so a tap on a bar answered with the shot's timing at the top of the
 * card (Alec, 2026-12-25).
 */
const FieldChart: React.FC<{
  field: OptionalFieldDef;
  /** In draw order, one per column; `xs[i]` is where shot `i` sits. */
  shots: ShotEntry[];
  /** Every shot in view, also those with no column, for numbering a day's. */
  all: readonly ShotEntry[];
  xs: readonly number[];
  width: number;
  ticks: readonly { x: number; label: string }[];
  today: string;
  held: HeldPick;
  /** The shot picked anywhere on the card, marked here with a line. */
  markedId: string | null;
  onOpen: OpenShot;
  /** A card's headline, or the smaller line above a chart further down one. */
  summaryClass: "trends__headline" | "trends__part";
}> = ({ field, shots, all, xs, width, ticks, today, held, markedId, onOpen, summaryClass }) => {
  const { index, props: scrubProps } = useScrub(shots.map((s) => s.id), held, markedId);
  const [, select] = held;
  const selected = index >= 0 ? shots[index] : null;
  // A day's shots share one spot, with their bars on top of each other.
  const groups = groupsBySpot(
    shots.map((s) => s.id),
    xs,
    xs.map(() => 0),
    (at) => fieldGroup(at.map((i) => shots[i]), all, field, today),
    // The row's shot becomes the picked one, as on the timing chart.
    (id, el) => {
      select(id);
      onOpen(id, el);
    },
  );
  /** The shot on `i`'s spot with the tallest bar, which is the one you can see. */
  const inView = (i: number) => {
    const level = (j: number) => fieldLevel(shots[j], field) ?? -1;
    return xs.reduce((best, x, j) => (x === xs[i] && level(j) > level(best) ? j : best), i);
  };
  const marked = shots.findIndex((s) => s.id === markedId);
  const callout = (s: ShotEntry) => fieldsCallout(s, [field], today);
  // A day's shots share the date too, so by ear they need telling apart.
  const readout = (s: ShotEntry, group: (typeof groups)[number]) =>
    group ? groupReadout(group, s.id) : callout(s);
  const H = unlabelledStripHeight();
  return (
    <div className="fieldchart">
      <p className={summaryClass}>{fieldSummary(shots, field)}</p>
      <PinLane
        W={width}
        testId={`${field.id}-callout`}
        hint={SHOT_HINT}
        reserve={{
          texts: shots.filter((_, i) => !groups[i]).map(callout),
          groups: [...new Set(groups)].filter((g) => g !== undefined),
          see: true,
        }}
        pick={
          selected && {
            cx: xs[index],
            text: callout(selected),
            group: groups[index],
            onOpen: (el) => onOpen(selected.id, el),
          }
        }
      />
      <svg
        className="trends__chart"
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        {...scrubProps((clientX, el) => {
          const near = pickNearest(xs, width, clientX, el);
          return near === null ? null : inView(near);
        })}
        aria-label={`${field.chartName} by shot. Use the arrow keys to move between shots.`}
        aria-valuemin={1}
        aria-valuemax={shots.length}
        aria-valuenow={selected ? index + 1 : shots.length}
        aria-valuetext={selected ? readout(selected, groups[index]) : "No shot selected"}
      >
        <StripRows
          fields={[field]}
          shots={shots}
          xs={xs}
          width={width}
          gutter={GUTTER}
          padRight={PAD_R}
          ticks={ticks}
          cursorX={marked >= 0 ? xs[marked] : null}
          selectedId={selected ? shots[inView(index)].id : null}
          labelled={false}
        />
      </svg>
    </div>
  );
};

/**
 * Bleeding and cramping by shot, for someone not tracking a rhythm: the same
 * charts as under the timing dots, one column per shot, on a card of their own.
 */
const FieldsCard: React.FC<{
  shots: ShotEntry[];
  fields: readonly OptionalFieldDef[];
  today: string;
  onOpen: OpenShot;
}> = ({ shots, fields, today, onOpen }) => {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const strips = answeredFields(shots, fields);
  const pick = useCardPick(strips.map((f) => f.id));
  const cardRef = useRef<HTMLElement | null>(null);
  useDismiss(cardRef, pick.id !== null, pick.clear);
  if (fields.length === 0 || shots.length === 0) return null;
  const waiting = fields.filter((f) => !strips.includes(f));
  if (strips.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">{emptyFieldsLine(waiting)}</p>
        <EmptyFieldsChart fields={waiting} shots={shots} today={today} />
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

  return (
    <section className="trends__card" ref={cardRef}>
      <div ref={wrapRef}>
        {strips.map((f) => (
          <FieldChart
            key={f.id}
            field={f}
            shots={shots}
            all={shots}
            xs={xs}
            width={W}
            ticks={ticks}
            today={today}
            held={pick.of(f.id)}
            markedId={pick.id}
            onOpen={onOpen}
            summaryClass="trends__headline"
          />
        ))}
      </div>
      {waiting.length > 0 && <p className="trends__basis">{waitingLine(waiting)}</p>}
    </section>
  );
};
