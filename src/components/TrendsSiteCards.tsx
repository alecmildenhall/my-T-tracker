// src/components/TrendsSiteCards.tsx
// The Trends card comparing shot sites, in two charts: pain and bleeding, then
// lumps and soreness. Every shot site sits in the same column of both, so one
// can be followed straight down (Alec, 2026-12-25). Wording
// lives in utils/trendsSites.ts, settled in the prototype. The rotation grid
// that used to sit beside it was cut to one line on Home ("Your last shot was
// in your right glute."), to keep Trends from piling up charts.
import React, { useRef, useState } from "react";
import { PinLane } from "./TrendsPin";
import { useWidth } from "./trendsChart";
import { useDismiss, restAboveBoxes, lineToClear, overlaps, BAR_HINT, useLane } from "./trendsCallout";
import type { ShotEntry } from "../types/shot";
import {
  measureSentence,
  measuresAnswered,
  measuresOffered,
  siteHeadline,
  siteChartId,
  siteCharts,
  siteOf,
  siteStats,
  siteEmptySentence,
  siteHint,
  sitePlaces,
  type SiteColumn,
  type SiteMeasure,
  type SitePlace,
} from "../utils/trendsSites";
import { countOfShots } from "../utils/trends";

/** Room for a column, so a label never breaks inside a word: "Right", or the
 *  wider "No position". */
const COLUMN = 37;
const COLUMN_NO_POSITION = 47;
/** The scale beside the boxes, and the gaps around it. */
const SCALE = 62;

const longestWord = (t: string) => Math.max(0, ...t.split(/[\s-]+/).map((w) => w.length));
/** How many columns wide a place's box is: one per side, or enough for the
 *  longest word of a typed name ("Ventrogluteal"), so it doesn't break inside
 *  it. About 7.2px a letter in the name's bold type, plus the box's padding.
 *  Past 14 letters it may break, or it would squeeze every other box. */
const span = (p: SitePlace) =>
  Math.max(p.sites.length, (Math.min(longestWord(p.name), 14) * 7.2 + 8) / COLUMN);

const columnsIn = (places: readonly SitePlace[]) =>
  places.reduce((n, p) => n + span(p), 0);

/** A label of ordinary words stays whole, even a hair past its column, since
 *  the labels beside it have room. Only a very long typed word may break. */
const labelClass = (label: string) =>
  `sitebars__label${longestWord(label) <= 8 ? " sitebars__label--whole" : ""}`;

/** Whole places, split over as few lines as a narrow phone needs, as evenly as
 *  they go: four are two and two, since three and one left the last looking
 *  like a mistake (Alec, 2026-12-25). Where they can't be even, the first lines
 *  hold more. With no width measured yet, one line. */
function linesOf(places: SitePlace[], width: number): SitePlace[][] {
  const column = places.some((p) => p.sites.some((s) => s.noPosition))
    ? COLUMN_NO_POSITION
    : COLUMN;
  const fits = width ? Math.max(2, (width - SCALE) / column) : Infinity;
  // The best split of the places from each one on, worked out from the last.
  // Fewest lines first; then the smallest sum of squared box counts, which is the
  // evenest. Boxes and not columns: a wide one alone looks as left out.
  type Split = { lines: SitePlace[][]; unevenness: number };
  const from: Split[] = [];
  from[places.length] = { lines: [], unevenness: 0 };
  for (let start = places.length - 1; start >= 0; start--) {
    let best: Split | undefined;
    for (let end = places.length; end > start; end--) {
      const line = places.slice(start, end);
      // A place too wide for any line still gets one to itself.
      if (columnsIn(line) > fits && line.length > 1) continue;
      const rest = from[end];
      const split = {
        lines: [line, ...rest.lines],
        unevenness: line.length ** 2 + rest.unevenness,
      };
      if (
        !best ||
        split.lines.length < best.lines.length ||
        (split.lines.length === best.lines.length && split.unevenness < best.unevenness)
      ) {
        best = split;
      }
    }
    from[start] = best!;
  }
  return from[0].lines;
}

/** The columns inside each line of boxes, all as wide as on the widest line, so
 *  a short line stops short. */
function lineColumns(line: readonly SitePlace[], widest: number): string {
  const spare = widest - columnsIn(line);
  return [...line.map(span), ...(spare > 0 ? [spare] : [])]
    .map((n) => `minmax(0, ${n}fr)`)
    .join(" ");
}

/** "right glute" → "Right glute", to lead a callout like the charts' dates. */
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/* ----------------------------------------------------- with nothing to draw */

/** Covered text goes from sight but not from a screen reader, and its room
 *  stays, so nothing moves. */
const unseen = (hidden: boolean) => (hidden ? { opacity: 0 } : undefined);

const Key: React.FC<{
  measures: readonly SiteMeasure[];
  hidden?: boolean;
  listRef?: React.Ref<HTMLUListElement>;
}> = ({ measures, hidden = false, listRef }) => (
  <ul ref={listRef} className="trends__key" style={unseen(hidden)}>
    {measures.map((m) => (
      <li key={m.id}>
        <span className="trends__swatch" style={{ background: m.colour }} />
        {m.label}
      </li>
    ))}
  </ul>
);

/** Boxes for no place in particular, for someone who hasn't logged one. */
const NO_PLACES = [1, 2].map((n) => ({
  name: `Shot site ${n}`,
  sides: ["Left", "Right"],
}));

/** The boxes with nothing in them (see TrendsEmpty): their own shot sites if
 *  they have logged any, with an outline where each answer would go. */
export const EmptySiteChart: React.FC<{
  shots?: readonly ShotEntry[];
  /** The measures the sentence above it names. */
  measures: readonly SiteMeasure[];
}> = ({ shots, measures }) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const lines = shots ? linesOf(sitePlaces(shots), width) : null;
  const widest = lines ? Math.max(...lines.map(columnsIn)) : 0;
  const drawn = lines
    ? lines.map((line) => ({
        columns: lineColumns(line, widest),
        places: line.map((p) => ({
          name: capitalize(p.name),
          sides: p.sites.map((s) => (s.noPosition ? "No position" : capitalize(s.side))),
        })),
      }))
    : [{ columns: "minmax(0, 1fr) minmax(0, 1fr)", places: NO_PLACES }];
  return (
    <div
      ref={ref}
      className="trends__emptychart trends__card--sites"
      aria-hidden="true"
      data-testid="empty-chart"
    >
      <Key measures={measures} />
      {drawn.map((line) => (
        <div key={line.places[0].name} className="sitebars sitebars--places sitebars--empty">
          <div className="sitebars__axis">
            <span>All shots</span>
            <span>Half</span>
            <span>No shots</span>
          </div>
          <div className="sitebars__plot" style={{ gridTemplateColumns: line.columns }}>
            {line.places.map((place) => (
              <div key={place.name} className="sitebars__place">
                <span className="sitebars__name">{place.name}</span>
                <div className="sitebars__sides">
                  {place.sides.map((side) => (
                    <div key={side} className="sitebars__group">
                      <span className="sitebars__bars">
                        {measures.map((m) => (
                          <span
                            key={m.id}
                            className="sitebars__slot"
                            style={{ borderColor: m.colour }}
                          />
                        ))}
                      </span>
                      {side && <span className={labelClass(side)}>{side}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

/* --------------------------------- pain, bleeding, lumps, soreness by site */

// Empty and partial states name the chart that will appear and what to fill in
// when they log a shot to get it, rather than a vague "this fills in".

export const SiteCompareCard: React.FC<{ shots: ShotEntry[] }> = ({ shots }) => {
  const [picked, setPicked] = useState<string | null>(null);
  // Which of the two charts it was tapped in: both mark the shot site, but the
  // callout rests by this one, since the other can be off the screen.
  const [pickedIn, setPickedIn] = useState<string | null>(null);
  const [taps, setTaps] = useState(0);
  // What of the lower chart's heading the callout landed on, hidden while it is
  // there like the hint, so no half lines of text stick out around it.
  const headlineRef = useRef<HTMLParagraphElement | null>(null);
  const keyRef = useRef<HTMLUListElement | null>(null);
  const [headlineCovered, setHeadlineCovered] = useState(false);
  const [keyCovered, setKeyCovered] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const [laneW, attachLane, laneRef] = useLane();
  useDismiss(cardRef, picked !== null, () => setPicked(null));
  const tapped = () =>
    cardRef.current?.querySelector(`[data-chart="${pickedIn}"] .sitebars__group.is-selected`) ??
    // A new range can leave that chart with nothing to draw.
    cardRef.current?.querySelector(".sitebars__group.is-selected") ??
    null;
  const sited = shots.filter((s) => siteOf(s) !== null);
  const offered = measuresOffered(sited.length ? sited : shots, shots);
  const outlines = (forShots?: readonly ShotEntry[]) =>
    siteCharts(offered).map((chart) => (
      <EmptySiteChart key={chart[0].id} shots={forShots} measures={chart} />
    ));

  if (sited.length === 0) {
    const ms = measuresAnswered(shots);
    if (ms.length === 0) {
      return (
        <section className="trends__card">
          <p className="trends__empty">
            {siteEmptySentence(true, offered)}
          </p>
          {outlines()}
        </section>
      );
    }
    return (
      <section className="trends__card">
        {ms.map((m) => {
          const a = shots.filter(m.answered);
          return (
            <p key={m.id} className="trends__headline">
              {measureSentence(m, a.filter(m.counts).length, a.length)}
            </p>
          );
        })}
        <p className="trends__basis">{siteHint(true, offered, ms)}</p>
        {outlines()}
      </section>
    );
  }

  const ms = measuresAnswered(sited);
  if (ms.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          {siteEmptySentence(false, offered)}
        </p>
        {outlines(sited)}
      </section>
    );
  }

  const places = sitePlaces(sited);
  const sites = places.flatMap((p) => p.sites);
  const sel = sites.find((s) => s.key === picked) ?? null;
  const statsOf = (site: SiteColumn, among: readonly SiteMeasure[]) =>
    among.map((m) => ({ m, st: siteStats(sited, site.key, m) }));
  const text = (site: SiteColumn, among: readonly SiteMeasure[]) =>
    `${capitalize(site.label)}${site.noPosition ? " with no position" : ""}: ` +
    statsOf(site, among)
      .map(({ m, st }) =>
        st.total
          ? `${m.label.toLowerCase()} ${countOfShots(st.yes, st.total)}`
          : `${m.label.toLowerCase()} not answered`,
      )
      .join(", ") +
    ".";

  const lines = linesOf(places, laneW);
  const widest = Math.max(...lines.map(columnsIn));
  const charts = siteCharts(ms);
  // A chart nobody has answered for keeps its place, as outlines under its own
  // sentence. The hint at the end then has nothing to add about it.
  const blank = siteCharts(offered).filter((chart) => !chart.some((m) => ms.includes(m)));
  const hint = siteHint(
    false,
    offered.filter((m) => !blank.some((chart) => chart.includes(m))),
    ms,
  );
  const blankCharts = (first: boolean) =>
    blank
      .filter((chart) => (chart[0].id === offered[0].id) === first)
      .map((chart) => (
        <div key={chart[0].id} className="siteblank">
          <p className="trends__empty">{siteEmptySentence(false, chart)}</p>
          <EmptySiteChart shots={sited} measures={chart} />
        </div>
      ));

  return (
    <section className="trends__card trends__card--sites" ref={cardRef}>
      {blankCharts(true)}
      <p className="trends__headline">{siteHeadline(sited, charts[0])}</p>
      <Key measures={charts[0]} />
      <PinLane
        laneRef={attachLane}
        W={laneW}
        testId="site-callout"
        hint={BAR_HINT}
        // Room for the whole callout: the boxes' names sit where a bar chart's
        // callout would drop into the space above a short bar.
        reserve={{ texts: sites.map((s) => text(s, ms)), chart: () => null }}
        pick={
          sel && {
            cx: 0,
            tap: taps,
            anchor: () => tapped()?.querySelector(".sitebars__bars") ?? null,
            text: text(sel, ms),
            onPlaced: (box) => {
              setHeadlineCovered(overlaps(box, headlineRef.current));
              setKeyCovered(overlaps(box, keyRef.current));
            },
            rest: (_left, _w, h) => {
              const line = lineToClear(tapped(), h);
              return restAboveBoxes(
                laneRef.current,
                line,
                line?.querySelector(".sitebars__group.is-selected")?.closest(".sitebars__place"),
                h,
              );
            },
          }
        }
      />
      {lines.map((line, at) => (
        <div key={line[0].name} className="siterows">
          {charts.map((chart, row) => (
            <React.Fragment key={chart[0].id}>
              {at === 0 && row > 0 && (
                <>
                  <p
                    ref={headlineRef}
                    className="trends__headline siterows__headline"
                    style={unseen(sel !== null && headlineCovered)}
                  >
                    {siteHeadline(sited, chart)}
                  </p>
                  <Key measures={chart} listRef={keyRef} hidden={sel !== null && keyCovered} />
                </>
              )}
              <div className="sitebars sitebars--places" data-chart={siteChartId(chart)}>
                <div className="sitebars__axis" aria-hidden="true">
                  <span>All shots</span>
                  <span>Half</span>
                  <span>No shots</span>
                </div>
                <div
                  className="sitebars__plot"
                  style={{ gridTemplateColumns: lineColumns(line, widest) }}
                >
                  {line.map((place) => (
                    <div key={place.name} className="sitebars__place">
                      <span className="sitebars__name" aria-hidden="true">
                        {capitalize(place.name)}
                      </span>
                      <div className="sitebars__sides">
                        {place.sites.map((site) => {
                          const cols = statsOf(site, chart);
                          const on = picked === site.key;
                          const none =
                            cols.some(({ st }) => st.total > 0) && cols.every(({ st }) => st.yes === 0);
                          const label = site.noPosition ? "No position" : capitalize(site.side);
                          return (
                            <button
                              key={site.key}
                              type="button"
                              className={`sitebars__group sitebars__group--tap${on ? " is-selected" : ""}`}
                              aria-pressed={on}
                              // Only what this chart shows. The callout has the rest.
                              aria-label={text(site, chart)}
                              onClick={() => {
                                setPicked(site.key);
                                setPickedIn(siteChartId(chart));
                                setTaps((n) => n + 1);
                              }}
                            >
                              <span className="sitebars__bars" aria-hidden="true">
                                {cols.map(({ m, st }) => (
                                  <span
                                    key={m.id}
                                    className={`sitebars__bar${st.total === 0 ? " is-empty" : ""}${on && st.total > 0 ? " is-selected" : ""}`}
                                    style={
                                      {
                                        "--h": st.total ? `${(st.yes / st.total) * 100}%` : "0%",
                                        "--c": m.colour,
                                      } as React.CSSProperties
                                    }
                                  />
                                ))}
                                {none && <span className="sitebars__none">None</span>}
                              </span>
                              {label && (
                                <span className={labelClass(label)} aria-hidden="true">
                                  {label}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </React.Fragment>
          ))}
        </div>
      ))}
      {hint && <p className="trends__basis">{hint}</p>}
      {blankCharts(false)}
    </section>
  );
};
