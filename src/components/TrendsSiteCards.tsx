// src/components/TrendsSiteCards.tsx
// Two Trends cards about where shots went: the rotation grid (which site,
// shot by shot) and pain, lumps and soreness compared site by site. Wording
// lives in utils/trendsSites.ts, settled in the prototype.
import React, { useState } from "react";
import type { ShotEntry } from "../types/shot";
import {
  lastSiteSentence,
  measureSentence,
  measuresAnswered,
  rotationCaption,
  rotationShots,
  siteHeadline,
  siteOf,
  siteStats,
  sitesUsed,
} from "../utils/trendsSites";
import { formatDateForDisplay } from "../utils/datetime";
import { useScrub } from "./trendsChart";
import type { OpenShot } from "./TrendsView";
import { ReadoutText } from "./TrendsStrips";

/* ---------------------------------------------------------------- rotation */

export const RotationCard: React.FC<{
  shots: ShotEntry[];
  today: string;
  onOpen: OpenShot;
}> = ({ shots, today, onOpen }) => {
  const recent = rotationShots(shots);
  const used = sitesUsed(shots);
  const { index, props: scrubProps } = useScrub(recent.map((s) => s.id));
  const pickColumn = (clientX: number, el: Element) => {
      // Columns, not cells: at 320px a column of twelve is ~8px wide, far too
      // small to tap, so the whole grid is one slider you drag along.
      const cells = el.querySelector(".rotation__cells");
      const rect = cells?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return null;
      const i = Math.floor(((clientX - rect.left) / rect.width) * recent.length);
      return Math.max(0, Math.min(recent.length - 1, i));
  };
  const sentence = lastSiteSentence(shots, today);
  if (!sentence || recent.length === 0) return null;

  const caption = rotationCaption(recent.length);
  const selected = index >= 0 ? recent[index] : null;
  const readout = (s: ShotEntry) =>
    `${formatDateForDisplay(s.date, today)}: ${siteOf(s)!.label}.`;
  const lastOn = (key: string) => {
    for (let i = shots.length - 1; i >= 0; i--) {
      if (siteOf(shots[i])?.key === key) return shots[i].date;
    }
    return null;
  };

  return (
    <section className="trends__card">
      <p className="trends__headline">{sentence}</p>
      <p className="trends__caption">{caption}</p>
      <div
        className="rotation"
        {...scrubProps(pickColumn)}
        aria-label="Shot sites. Use the arrow keys to move between shots."
        aria-valuemin={1}
        aria-valuemax={recent.length}
        aria-valuenow={selected ? index + 1 : recent.length}
        aria-valuetext={selected ? readout(selected) : "No shot selected"}
      >
        {used.map((u) => {
          const last = lastOn(u.key);
          return (
            <div key={u.key} className="rotation__row" aria-hidden="true">
              <span className="rotation__label">{u.label}</span>
              <span
                className="rotation__cells"
                style={{
                  gridTemplateColumns: `repeat(${recent.length}, minmax(0, 1fr))`,
                }}
              >
                {recent.map((s, i) => {
                  const here = siteOf(s)?.key === u.key;
                  const cls = [
                    "rotation__cell",
                    here && "is-on",
                    here && i === recent.length - 1 && "is-newest",
                    here && i === index && "is-selected",
                    i === index && "is-column",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return <i key={s.id} className={cls} />;
                })}
              </span>
              <span className="rotation__last">
                {last ? `last ${formatDateForDisplay(last, today)}` : ""}
              </span>
            </div>
          );
        })}
      </div>
      <p className="trends__readout">
        {selected ? (
          <>
            <span><ReadoutText text={readout(selected)} /></span>{" "}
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
            Tap or drag along the grid to see a shot.
          </span>
        )}
      </p>
    </section>
  );
};

/* ------------------------------------------- pain, lumps, soreness by site */

const NO_SITE_HINT =
  "Add the shot site when you log, and this shows pain, lumps and soreness for each shot site.";

export const SiteCompareCard: React.FC<{ shots: ShotEntry[] }> = ({ shots }) => {
  const [picked, setPicked] = useState<string | null>(null);
  const sited = shots.filter((s) => siteOf(s) !== null);

  if (sited.length === 0) {
    const ms = measuresAnswered(shots);
    if (ms.length === 0) {
      return (
        <section className="trends__card">
          <p className="trends__empty">
            Add the shot site when you log a shot, and this fills in.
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
        <p className="trends__basis">{NO_SITE_HINT}</p>
      </section>
    );
  }

  const ms = measuresAnswered(sited);
  if (ms.length === 0) {
    return (
      <section className="trends__card">
        <p className="trends__empty">
          Answer injection pain, soreness or the lump question when you log a
          shot, and this fills in.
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
          <span>All</span>
          <span>Half</span>
          <span>None</span>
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
      <p className="trends__readout">
        {sel ? (
          <span>
            {sel.u.label}: {measureSentence(sel.m, sel.st.yes, sel.st.total)}
          </span>
        ) : (
          <span className="trends__hint">Tap a bar to see its count.</span>
        )}
      </p>
    </section>
  );
};
