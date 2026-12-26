// src/components/TrendsPin.tsx
//
// The pinned callout every chart shows when you pick a mark, settled in the
// "Pinned callout review" and "Trends charts review" prototypes (Alec,
// 2026-12-19 and 2026-12-20). A lane above each plot holds the hint until a
// mark is picked; then a callout, with a thin line down to the mark, says what
// it is. On a line or dot chart the callout takes the hint's place. On a bar
// chart it rests just above the tapped bar, and the hint stays unless the
// callout really lands on it.
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ReadoutText } from "./TrendsStrips";
import { barTop, overlaps, type PinGroup, type Rest } from "./trendsCallout";

/** Below this lane width "See this shot" is spoken but not shown: "›" only. */
const NARROW = 480;

export interface Pick {
  /** The mark's centre, in lane pixels. */
  cx: number;
  /** Bar charts: the tapped bar, measured each time the callout is placed so
   *  it follows the bar when the chart's width changes. Overrides `cx`. */
  anchor?: () => Element | null;
  /** Counts the taps, when where the callout goes depends on the tap (which
   *  chart, how far the page is scrolled) and not only on what it says: it is
   *  placed again each time this changes. */
  tap?: number;
  text: string;
  /** Opens the shot. A callout without it is static (bar charts). */
  onOpen?: (el: HTMLButtonElement) => void;
  /** Bar charts: where the callout rests above the tapped bar. */
  rest?: Rest;
  /** Told where the callout landed each time it is placed. */
  onPlaced?: (box: DOMRect | null) => void;
  /** Several shots on one spot: shown in place of `text` and `onOpen`. */
  group?: PinGroup;
}

/** The date and what the shots share, then a tight list of them. */
const GroupBox: React.FC<{ group: PinGroup }> = ({ group }) => (
  <div className="pin__box pin__box--group">
    <span>
      <ReadoutText text={group.title} />
    </span>
    <ul className="pin__rows">
      {group.rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            className="pin__row"
            onClick={(e) => r.onOpen(e.currentTarget)}
          >
            {r.label}
            <span className="visually-hidden">. See this shot</span>
            <span aria-hidden="true" className="pin__see">
              {"\u00a0"}›
            </span>
          </button>
        </li>
      ))}
    </ul>
  </div>
);

const groupKey = (g: PinGroup) => [g.title, ...g.rows.map((r) => r.label)].join("|");

export const PinLane: React.FC<{
  laneRef?: (el: HTMLDivElement | null) => void;
  W: number;
  hint: string;
  testId: string;
  /** Every callout text the chart can show, so the lane is sized once, before
   *  any pick, and never jumps. Bar charts pass `chart` and get only what the
   *  tallest bar leaves; line charts get the whole callout plus a short
   *  leader, so a callout that wraps on a narrow phone never lands on the
   *  dots or moves the plot under a dragging finger. `see` measures the
   *  "See this shot ›" a line chart's callout ends with. A shot sharing its
   *  spot passes its group instead of a text. */
  reserve?: {
    texts: string[];
    groups?: PinGroup[];
    chart?: () => HTMLElement | null;
    see?: boolean;
  };
  pick: Pick | null;
}> = ({ laneRef, W, hint, testId, reserve, pick }) => {
  const measure = useRef<HTMLDivElement | null>(null);
  const hintSize = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLSpanElement | null>(null);
  const [covered, setCovered] = useState(false);
  // The callout is placed before the lane is sized, since a child's effects run
  // first, so sizing the lane places it again.
  const placeAgain = useRef<(() => void) | null>(null);
  const onPlacer = useCallback((place: () => void) => {
    placeAgain.current = place;
    return () => {
      placeAgain.current = null;
    };
  }, []);
  const lane = useRef<HTMLDivElement | null>(null);
  const setLane = useCallback(
    (el: HTMLDivElement | null) => {
      lane.current = el;
      laneRef?.(el);
    },
    [laneRef],
  );
  const reserveRef = useRef(reserve);
  useLayoutEffect(() => {
    reserveRef.current = reserve;
  });
  const key = [
    ...(reserve?.texts ?? []),
    ...(reserve?.groups ?? []).map(groupKey),
  ].join("|");

  useLayoutEffect(() => {
    const r = reserveRef.current;
    if (!r || !measure.current) return;
    const tallestText = Math.max(
      0,
      ...[...measure.current.children].map((c) => (c as HTMLElement).offsetHeight),
    );
    const chart = r.chart?.() ?? null;
    let room = 0;
    if (chart) {
      const plots = [...chart.querySelectorAll(".sitebars__bars")];
      const bars = [...chart.querySelectorAll(".sitebars__bar")];
      if (plots.length && bars.length) {
        const plotTop = Math.min(...plots.map((b) => b.getBoundingClientRect().top));
        room = Math.max(0, Math.min(...bars.map(barTop)) - plotTop);
      }
    }
    const tallest = Math.max(
      // Larger text can wrap the hint onto more lines than any callout.
      hintSize.current?.offsetHeight ?? 0,
      r.chart ? tallestText + 14 - room : tallestText + 4,
    );
    // Set on the element, like the callout's own placement: no render round
    // trip, so the lane is never painted at the wrong height.
    if (lane.current) {
      const height = Math.max(r.chart ? 22 : 44, Math.ceil(tallest));
      lane.current.style.height = `${height}px`;
      placeAgain.current?.();
    }
  }, [W, key, hint]);

  // Bar charts keep the hint unless the placed callout overlaps it: measured
  // after placement, never predicted from bar heights.
  const onPlaced = (box: DOMRect | null) => {
    setCovered(overlaps(box, hintRef.current));
    pick?.onPlaced?.(box);
  };

  const line = reserve && !reserve.chart;

  // The measuring copies sit outside the live region, so they are never part
  // of what it says, and out of the flow, so they take no room.
  return (
    <>
      {reserve && (
        <div
          ref={hintSize}
          className="pin__measure pin__measure--hint"
          style={{ width: W }}
          data-hint={hint}
          aria-hidden="true"
        />
      )}
      {reserve && (
        <div ref={measure} className="pin__measure" aria-hidden="true">
          {reserve.texts.map((t) => (
            <span key={t} className="pin__box" style={{ maxWidth: W }}>
              <span>
                <ReadoutText text={t} />
                {reserve.see && <SeeThisShot W={W} />}
              </span>
            </span>
          ))}
          {/* In a box as wide as the lane, so it wraps as the callout will. */}
          {reserve.groups?.map((g) => (
            <div key={g.rows[0].id} style={{ width: W }}>
              <GroupBox group={g} />
            </div>
          ))}
        </div>
      )}
      <div
        ref={setLane}
        className={line ? "pin__lane pin__lane--line" : "pin__lane"}
        // A line chart is a slider, and a slider says its own value: speaking
        // the callout too said every shot twice. Bars have no such value.
        aria-live={line ? undefined : "polite"}
        data-testid={testId}
      >
        {(!pick || pick.rest) && (
          <span
            ref={hintRef}
            className="trends__hint"
            style={pick && covered ? { visibility: "hidden" } : undefined}
          >
            {hint}
          </span>
        )}
        {pick && (
          <Pin
            W={W}
            onPlacer={onPlacer}
            {...pick}
            onPlaced={pick.rest ? onPlaced : undefined}
          />
        )}
      </div>
    </>
  );
};

/** A line chart callout's link text: spoken but not shown on a narrow lane. */
const SeeThisShot: React.FC<{ W: number }> = ({ W }) => (
  <>
    {" "}
    <span className="pin__see">
      {W < NARROW ? <span className="visually-hidden">See this shot</span> : "See this shot"}
      <span aria-hidden="true"> ›</span>
    </span>
  </>
);

const Pin: React.FC<
  Pick & {
    W: number;
    /** Handed the function that places it, for the lane to call again. */
    onPlacer: (place: () => void) => () => void;
    onPlaced?: (box: DOMRect | null) => void;
  }
> = ({ W, onPlacer, cx: givenCx, text, onOpen, rest, onPlaced, anchor, tap, group }) => {
  const content = group ? groupKey(group) : text;
  const ref = useRef<HTMLElement | null>(null);
  const latest = useRef({ rest, onPlaced, anchor });
  useLayoutEffect(() => {
    latest.current = { rest, onPlaced, anchor };
  });
  // Placed in the DOM directly, measured from its real rendered size, then
  // reported: no render round trip, so it never paints in the wrong place.
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const bar = latest.current.anchor?.();
      const lane = el.parentElement?.getBoundingClientRect();
      let cx = givenCx;
      if (bar && lane) {
        const r = bar.getBoundingClientRect();
        cx = r.left + r.width / 2 - lane.left;
      }
      // Measured from the left edge: left where the last callout sat, it could
      // only be as wide as the room beside it, and would wrap onto the plot.
      el.style.left = "0px";
      const w = el.offsetWidth;
      const left = Math.max(0, Math.min(W - w, cx - w / 2));
      el.style.left = `${left}px`;
      el.style.setProperty("--leader", `${cx - left}px`);
      const box = el.querySelector<HTMLElement>(".pin__box");
      const boxH = box?.offsetHeight ?? 32;
      const r = latest.current.rest;
      if (r) {
        // Above the tapped bar, the leader running down to its top.
        const at = r(left, w, boxH);
        el.style.top = `${at.top}px`;
        el.style.setProperty("--leader-h", `${Math.max(0, at.height - boxH)}px`);
      } else {
        // At the top of the lane, the leader running down to the plot.
        const room = el.parentElement?.clientHeight ?? 44;
        el.style.setProperty("--leader-h", `${Math.max(4, room - boxH)}px`);
      }
      latest.current.onPlaced?.(box?.getBoundingClientRect() ?? null);
    };
    place();
    return onPlacer(place);
  }, [givenCx, W, content, tap, onPlacer]);

  const style = { maxWidth: W } as React.CSSProperties;
  const leader = <span className="pin__leader" aria-hidden="true" />;
  if (group) {
    return (
      <div
        ref={(el) => {
          ref.current = el;
        }}
        className="pin pin--group"
        style={style}
      >
        <GroupBox group={group} />
        {leader}
      </div>
    );
  }
  if (onOpen) {
    return (
      <button
        ref={(el) => {
          ref.current = el;
        }}
        type="button"
        className="pin"
        style={style}
        onClick={(e) => onOpen(e.currentTarget)}
      >
        <span className="pin__box">
          <span>
            <ReadoutText text={text} />
            <SeeThisShot W={W} />
          </span>
        </span>
        {leader}
      </button>
    );
  }
  return (
    <p
      ref={(el) => {
        ref.current = el;
      }}
      className="pin pin--static"
      style={style}
    >
      <span className="pin__box">
        <span>
          <ReadoutText text={text} />
        </span>
      </span>
      {leader}
    </p>
  );
};
