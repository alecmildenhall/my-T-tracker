// src/components/TrendsSiteCards.tsx
// The Trends card comparing pain, lumps and soreness site by site. Wording
// lives in utils/trendsSites.ts, settled in the prototype. The rotation grid
// that used to sit beside it was cut to one line on Home ("Your last shot was
// in your right glute."), to keep Trends from piling up charts.
import React, { useState } from "react";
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
import { ReadoutText } from "./TrendsStrips";

/** "right glute" → "Right glute", to lead a readout like the charts' dates. */
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/* ------------------------------------------- pain, lumps, soreness by site */

// Empty and partial states name the chart that will appear and what to fill in
// when they log a shot to get it, rather than a vague "this fills in".

export const SiteCompareCard: React.FC<{ shots: ShotEntry[] }> = ({ shots }) => {
  const [picked, setPicked] = useState<string | null>(null);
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
  const sel = (() => {
    if (!picked) return null;
    for (const b of bars) {
      for (const c of b.cols) {
        if (`${b.u.key}|${c.m.id}` === picked) return { u: b.u, ...c };
      }
    }
    return null;
  })();

  const hint = siteHint(false, SITE_MEASURES.filter((m) => !ms.includes(m)));

  return (
    <section className="trends__card">
      <p className="trends__headline">{siteHeadline(sited)}</p>
      <ul className="trends__key">
        {ms.map((m) => (
          <li key={m.id}>
            <span className="trends__swatch" style={{ background: m.colour }} />
            {m.label}
          </li>
        ))}
      </ul>
      <div className="sitebars">
        <div className="sitebars__axis" aria-hidden="true">
          <span>All shots</span>
          <span>Half</span>
          <span>No shots</span>
        </div>
        <div className="sitebars__plot">
          {bars.map(({ u, cols }) => (
            <div key={u.key} className="sitebars__group">
              <div className="sitebars__bars">
                {cols.map(({ m, st }) => {
                  if (st.total === 0) {
                    return <span key={m.id} className="sitebars__bar is-empty" aria-hidden="true" />;
                  }
                  const id = `${u.key}|${m.id}`;
                  const on = picked === id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`sitebars__bar${on ? " is-selected" : ""}`}
                      aria-pressed={on}
                      aria-label={`${u.label}, ${m.label}: ${st.yes} of ${st.total} ${
                        st.total === 1 ? "shot" : "shots"
                      }`}
                      style={
                        {
                          "--h": `${(st.yes / st.total) * 100}%`,
                          "--c": m.colour,
                        } as React.CSSProperties
                      }
                      onClick={() => setPicked(on ? null : id)}
                    />
                  );
                })}
              </div>
              <span className="sitebars__label">{u.label}</span>
            </div>
          ))}
        </div>
      </div>
      {hint && <p className="trends__basis">{hint}</p>}
      <p className="trends__readout">
        {sel ? (
          <span>
            <ReadoutText
              text={`${capitalize(sel.u.label)}: ${measureSentence(sel.m, sel.st.yes, sel.st.total)}`}
            />
          </span>
        ) : (
          <span className="trends__hint">Tap a bar to see its count.</span>
        )}
      </p>
    </section>
  );
};
