// src/components/TrendsSiteCards.tsx
// The Trends card comparing pain, lumps and soreness site by site. Wording
// lives in utils/trendsSites.ts, settled in the prototype. The rotation grid
// that used to sit beside it was cut to one line on Home ("Your last shot was
// in your right glute."), to keep Trends from piling up charts.
import React, { useRef, useState } from "react";
import { PinLane } from "./TrendsPin";
import { useDismiss, restAbove, BAR_HINT, useLaneWidth } from "./trendsCallout";
import type { ShotEntry } from "../types/shot";
import {
  measureSentence,
  measuresAnswered,
  siteHeadline,
  siteOf,
  siteStats,
  siteHint,
  sitesUsed,
  SITE_MEASURES,
} from "../utils/trendsSites";

/** "right glute" → "Right glute", to lead a callout like the charts' dates. */
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/* ------------------------------------------- pain, lumps, soreness by site */

// Empty and partial states name the chart that will appear and what to fill in
// when they log a shot to get it, rather than a vague "this fills in".

export const SiteCompareCard: React.FC<{ shots: ShotEntry[] }> = ({ shots }) => {
  const [picked, setPicked] = useState<string | null>(null);
  const [pickX, setPickX] = useState(0);
  const cardRef = useRef<HTMLElement | null>(null);
  const laneRef = useRef<HTMLDivElement | null>(null);
  const [laneW, laneWRef] = useLaneWidth();
  useDismiss(cardRef, picked !== null, () => setPicked(null));
  const sited = shots.filter((s) => siteOf(s) !== null);

  if (sited.length === 0) {
    const ms = measuresAnswered(shots);
    if (ms.length === 0) {
      return (
        <section className="trends__card">
          <p className="trends__empty">
            A chart comparing pain, lumps and soreness at each shot site appears
            here once you add the shot site and answer those questions when you
            log a shot.
          </p>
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
        <p className="trends__basis">
          {siteHint(true, SITE_MEASURES.filter((m) => !ms.includes(m)))}
        </p>
      </section>
    );
  }

  const ms = measuresAnswered(sited);
  if (ms.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          A chart comparing pain, lumps and soreness at each shot site appears
          here once you answer the injection pain, soreness or lump questions
          when you log a shot.
        </p>
      </section>
    );
  }

  const used = sitesUsed(sited);
  const bars = used.map((u) => ({
    u,
    cols: ms.map((m) => ({ m, st: siteStats(sited, u.key, m) })),
  }));
  const sel = bars.find((b) => b.u.key === picked) ?? null;
  const text = (b: (typeof bars)[number]) =>
    `${capitalize(b.u.label)}: ` +
    b.cols
      .map(({ m, st }) =>
        st.total
          ? `${m.label.toLowerCase()} ${st.yes} of ${st.total} ${st.total === 1 ? "shot" : "shots"}`
          : `${m.label.toLowerCase()} not answered`,
      )
      .join(", ") +
    ".";

  const hint = siteHint(false, SITE_MEASURES.filter((m) => !ms.includes(m)));

  return (
    <section className="trends__card" ref={cardRef}>
      <p className="trends__headline">{siteHeadline(sited)}</p>
      <ul className="trends__key">
        {ms.map((m) => (
          <li key={m.id}>
            <span className="trends__swatch" style={{ background: m.colour }} />
            {m.label}
          </li>
        ))}
      </ul>
      <PinLane
        laneRef={(el) => {
          laneRef.current = el;
          laneWRef(el);
        }}
        W={laneW}
        testId="site-callout"
        hint={BAR_HINT}
        reserve={{ texts: bars.map(text), chart: () => cardRef.current }}
        pick={
          sel && {
            cx: pickX,
            text: text(sel),
            rest: (left, w, h) =>
              restAbove(
                laneRef.current,
                cardRef.current,
                [
                  ...(cardRef.current?.querySelectorAll(
                    ".sitebars__group.is-selected .sitebars__bar.is-selected",
                  ) ?? []),
                ],
                left,
                w,
                h,
              ),
          }
        }
      />
      <div className="sitebars">
        <div className="sitebars__axis" aria-hidden="true">
          <span>All shots</span>
          <span>Half</span>
          <span>No shots</span>
        </div>
        <div className="sitebars__plot">
          {bars.map((bar) => {
            const { u, cols } = bar;
            const on = picked === u.key;
            const n = sited.filter((x) => siteOf(x)?.key === u.key).length;
            return (
              <button
                key={u.key}
                type="button"
                className={`sitebars__group sitebars__group--tap${on ? " is-selected" : ""}`}
                aria-pressed={on}
                aria-label={text(bar)}
                onClick={(e) => {
                  const lane = laneRef.current?.getBoundingClientRect();
                  const r = (e.currentTarget.querySelector(".sitebars__bars") ?? e.currentTarget).getBoundingClientRect();
                  if (lane) setPickX(r.left + r.width / 2 - lane.left);
                  setPicked(u.key);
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
                </span>
                <span className="sitebars__label" aria-hidden="true">{u.label}</span>
                <span className="sitebars__n" aria-hidden="true">{`${n} ${n === 1 ? "shot" : "shots"}`}</span>
              </button>
            );
          })}
        </div>
      </div>
      {hint && <p className="trends__basis">{hint}</p>}
    </section>
  );
};
