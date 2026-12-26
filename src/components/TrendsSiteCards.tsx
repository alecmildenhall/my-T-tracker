// src/components/TrendsSiteCards.tsx
// The Trends card comparing shot sites, in two charts: pain and bleeding, then
// lumps and soreness. Every shot site sits in the same column of both, so one
// can be followed straight down (Alec, 2026-12-25). Wording
// lives in utils/trendsSites.ts, settled in the prototype. The rotation grid
// that used to sit beside it was cut to one line on Home ("Your last shot was
// in your right glute."), to keep Trends from piling up charts.
import React, { useCallback, useRef, useState } from "react";
import { PinLane } from "./TrendsPin";
import { useWidth } from "./trendsChart";
import { useDismiss, restAboveBoxes, BAR_HINT } from "./trendsCallout";
import type { ShotEntry } from "../types/shot";
import {
  measureSentence,
  measuresAnswered,
  measuresOffered,
  siteHeadline,
  siteChartId,
  siteCharts,
  siteOf,
  siteReadout,
  siteStats,
  siteEmptySentence,
  siteHint,
  sitePlaces,
  type SiteColumn,
  type SiteMeasure,
  type SitePlace,
} from "../utils/trendsSites";

/** Room for a column, so a label never breaks inside a word: "Right", or the
 *  wider "No position". */
const COLUMN = 37;
const COLUMN_NO_POSITION = 47;
/** The scale beside the boxes, and the gaps around it. */
const SCALE = 62;

/** How much larger than usual the page's text is, since a column has to hold
 *  words at that size. */
const textScale = () =>
  (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;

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
  const fits = width ? Math.max(2, (width - SCALE) / (column * textScale())) : Infinity;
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

const Key: React.FC<{ measures: readonly SiteMeasure[] }> = ({ measures }) => (
  <ul className="trends__key">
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

/**
 * One line of boxes, under its own room for a callout. Every line has some, on
 * both charts, so a callout never lands on a summary, a key or the line above
 * (Alec, 2026-12-25).
 */
const SiteLine: React.FC<{
  /** Every shot in range, not only those with a site: whether a shot's lump was
   *  asked about depends on the one logged after it. */
  shots: ShotEntry[];
  chart: readonly SiteMeasure[];
  line: SitePlace[];
  columns: string;
  W: number;
  testId: string;
  /** Only on a chart's first line, so it is said once. */
  hint?: string;
  /** The picked shot site, and if it was tapped in this chart. */
  picked: string | null;
  tappedHere: boolean;
  onPick: (site: string) => void;
}> = ({ shots, chart, line, columns, W, testId, hint, picked, tappedHere, onPick }) => {
  const lane = useRef<HTMLDivElement | null>(null);
  // Never a new one each render: see `useLane`.
  const attach = useCallback((el: HTMLDivElement | null) => {
    lane.current = el;
  }, []);
  const tapped = () =>
    lane.current?.parentElement?.querySelector(".sitebars__group.is-selected") ?? null;
  const text = (site: SiteColumn) => siteReadout(shots, site, chart);
  const sites = line.flatMap((p) => p.sites);
  const sel = tappedHere ? sites.find((s) => s.key === picked) : undefined;
  return (
    <div className="siteline">
      <PinLane
        laneRef={attach}
        W={W}
        testId={testId}
        hint={hint}
        // Room for the whole callout: the boxes' names sit where a bar chart's
        // callout would drop into the space above a short bar.
        reserve={{ texts: sites.map(text), chart: () => null }}
        pick={
          sel
            ? {
                cx: 0,
                anchor: () => tapped()?.querySelector(".sitebars__bars") ?? null,
                text: text(sel),
                rest: (_left, _w, h) =>
                  restAboveBoxes(
                    lane.current,
                    tapped()?.closest(".sitebars"),
                    tapped()?.closest(".sitebars__place"),
                    h,
                  ),
              }
            : null
        }
      />
      <div className="sitebars sitebars--places" data-chart={siteChartId(chart)}>
        <div className="sitebars__axis" aria-hidden="true">
          <span>All shots</span>
          <span>Half</span>
          <span>No shots</span>
        </div>
        <div className="sitebars__plot" style={{ gridTemplateColumns: columns }}>
          {line.map((place) => (
            <div key={place.name} className="sitebars__place">
              <span className="sitebars__name" aria-hidden="true">
                {capitalize(place.name)}
              </span>
              <div className="sitebars__sides">
                {place.sites.map((site) => {
                  const cols = chart.map((m) => ({ m, st: siteStats(shots, site.key, m) }));
                  const marked = picked === site.key;
                  const on = marked && tappedHere;
                  const none =
                    cols.some(({ st }) => st.total > 0) && cols.every(({ st }) => st.yes === 0);
                  const label = site.noPosition ? "No position" : capitalize(site.side);
                  return (
                    <button
                      key={site.key}
                      type="button"
                      className={`sitebars__group sitebars__group--tap${
                        on ? " is-selected" : marked ? " is-linked" : ""
                      }`}
                      aria-pressed={on}
                      aria-label={text(site)}
                      onClick={() => onPick(site.key)}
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
    </div>
  );
};

export const SiteCompareCard: React.FC<{ shots: ShotEntry[] }> = ({ shots }) => {
  // The chart it was tapped in answers. The other lightly marks the same site.
  const [picked, setPicked] = useState<{ chart: string; site: string } | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const [widthRef, width] = useWidth<HTMLDivElement>();
  useDismiss(cardRef, picked !== null, () => setPicked(null));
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
  const lines = linesOf(places, width);
  const widest = Math.max(...lines.map(columnsIn));
  const charts = siteCharts(ms);
  // A new range can leave the tapped chart with nothing to draw. What was said
  // about it goes, and so does the mark in the other.
  const pick = picked && charts.some((c) => siteChartId(c) === picked.chart) ? picked : null;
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
      {/* Each chart whole, however many lines it takes: every line of pain and
          bleeding, then every line of lumps and soreness (Alec, 2026-12-25). */}
      {charts.map((chart, at) => {
        const id = siteChartId(chart);
        return (
          <div key={id} className="siterows" ref={at === 0 ? widthRef : undefined}>
            <p className="trends__headline">{siteHeadline(sited, chart)}</p>
            <Key measures={chart} />
            {lines.map((line, n) => (
              <SiteLine
                key={line[0].name}
                shots={shots}
                chart={chart}
                line={line}
                columns={lineColumns(line, widest)}
                W={width}
                testId={n === 0 ? `${id}-callout` : `${id}-callout-${n + 1}`}
                hint={n === 0 ? BAR_HINT : undefined}
                picked={pick?.site ?? null}
                tappedHere={pick?.chart === id}
                onPick={(site) => setPicked({ chart: id, site })}
              />
            ))}
          </div>
        );
      })}
      {hint && <p className="trends__basis">{hint}</p>}
      {blankCharts(false)}
    </section>
  );
};
