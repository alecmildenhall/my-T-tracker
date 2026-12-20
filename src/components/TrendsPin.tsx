// src/components/TrendsPin.tsx
//
// The pinned callout every chart shows when you pick a mark, settled in the
// "Pinned callout review" and "Trends charts review" prototypes (Alec,
// 2026-12-19 and 2026-12-20). A lane above each plot holds the hint until a
// mark is picked; then a callout, with a thin line down to the mark, says what
// it is. On a line or dot chart the callout takes the hint's place. On a bar
// chart it rests just above the tapped bar, and the hint stays unless the
// callout really lands on it.
import React, { useLayoutEffect, useRef, useState } from "react";
import { ReadoutText } from "./TrendsStrips";
import { barTop, type Rest } from "./trendsCallout";

/** Below this lane width "See this shot" is spoken but not shown: "›" only. */
const NARROW = 480;

export interface Pick {
  /** The mark's centre, in lane pixels. */
  cx: number;
  text: string;
  /** Opens the shot. A callout without it is static (bar charts). */
  onOpen?: (el: HTMLButtonElement) => void;
  /** Bar charts: where the callout rests above the tapped bar. */
  rest?: Rest;
}

export const PinLane: React.FC<{
  laneRef?: (el: HTMLDivElement | null) => void;
  W: number;
  hint: string;
  testId: string;
  /** Bar charts: every callout text, so the lane is sized once, before any
   *  pick, to only the room the tallest bar leaves, and never jumps. */
  reserve?: { texts: string[]; chart: () => HTMLElement | null };
  pick: Pick | null;
}> = ({ laneRef, W, hint, testId, reserve, pick }) => {
  const measure = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLSpanElement | null>(null);
  const [covered, setCovered] = useState(false);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const reserveRef = useRef(reserve);
  useLayoutEffect(() => {
    reserveRef.current = reserve;
  });
  const key = reserve ? reserve.texts.join("|") : "";

  useLayoutEffect(() => {
    const r = reserveRef.current;
    if (!r || !measure.current) return;
    const tallestText = Math.max(
      0,
      ...[...measure.current.children].map((c) => (c as HTMLElement).offsetHeight),
    );
    const chart = r.chart();
    let room = 0;
    if (chart) {
      const plots = [...chart.querySelectorAll(".sitebars__bars")];
      const bars = [...chart.querySelectorAll(".sitebars__bar")];
      if (plots.length && bars.length) {
        const plotTop = Math.min(...plots.map((b) => b.getBoundingClientRect().top));
        room = Math.max(0, Math.min(...bars.map(barTop)) - plotTop);
      }
    }
    setHeight(Math.max(22, Math.ceil(tallestText + 14 - room)));
  }, [W, key]);

  // Bar charts keep the hint unless the placed callout overlaps it: measured
  // after placement, never predicted from bar heights.
  const onPlaced = (box: DOMRect | null) => {
    const h = hintRef.current?.getBoundingClientRect();
    setCovered(
      !!box &&
        !!h &&
        box.left < h.right &&
        box.right > h.left &&
        box.top < h.bottom &&
        box.bottom > h.top,
    );
  };

  return (
    <div
      ref={laneRef}
      className="pin__lane"
      aria-live="polite"
      data-testid={testId}
      style={reserve ? { height } : undefined}
    >
      {reserve && (
        <div ref={measure} className="pin__measure" aria-hidden="true">
          {reserve.texts.map((t) => (
            <span key={t} className="pin__box" style={{ maxWidth: W }}>
              <span>
                <ReadoutText text={t} />
              </span>
            </span>
          ))}
        </div>
      )}
      {(!pick || pick.rest) && (
        <span
          ref={hintRef}
          className="trends__hint"
          style={pick && covered ? { visibility: "hidden" } : undefined}
        >
          {hint}
        </span>
      )}
      {pick && <Pin W={W} {...pick} onPlaced={pick.rest ? onPlaced : undefined} />}
    </div>
  );
};

const Pin: React.FC<
  Pick & { W: number; onPlaced?: (box: DOMRect | null) => void }
> = ({ W, cx, text, onOpen, rest, onPlaced }) => {
  const ref = useRef<HTMLElement | null>(null);
  const latest = useRef({ rest, onPlaced });
  useLayoutEffect(() => {
    latest.current = { rest, onPlaced };
  });
  // Placed in the DOM directly, measured from its real rendered size, then
  // reported: no render round trip, so it never paints in the wrong place.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const left = Math.max(0, Math.min(W - w, cx - w / 2));
    el.style.left = `${left}px`;
    el.style.setProperty("--leader", `${cx - left}px`);
    const box = el.querySelector<HTMLElement>(".pin__box");
    const boxH = box?.offsetHeight ?? 32;
    const r = latest.current.rest;
    if (r) {
      // Above the tapped bar, the leader running down to its top.
      const place = r(left, w, boxH);
      el.style.top = `${place.top}px`;
      el.style.setProperty("--leader-h", `${Math.max(0, place.height - boxH)}px`);
    } else {
      // At the top of the lane, the leader running down to the plot.
      const laneH = el.parentElement?.clientHeight ?? 44;
      el.style.setProperty("--leader-h", `${Math.max(4, laneH - boxH)}px`);
    }
    latest.current.onPlaced?.(box?.getBoundingClientRect() ?? null);
  }, [cx, W, text]);

  const style = { maxWidth: W } as React.CSSProperties;
  const leader = <span className="pin__leader" aria-hidden="true" />;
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
            <ReadoutText text={text} />{" "}
            <span className="pin__see">
              {W < NARROW ? (
                <span className="visually-hidden">See this shot</span>
              ) : (
                "See this shot"
              )}
              <span aria-hidden="true"> ›</span>
            </span>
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
