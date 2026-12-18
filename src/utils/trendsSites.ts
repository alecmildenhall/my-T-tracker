// src/utils/trendsSites.ts
// Selectors and sentences for the second set of Trends charts: where shots
// went (rotation), how each site settled (pain, lumps, soreness), and dose.
// Pure and unit-tested, like utils/trends.ts, so the wording is pinned.
import type { ShotEntry } from "../types/shot";
import { isPainLevel, isSorenessDuration } from "../types/shot";
import { formatDateForDisplay } from "./datetime";

/* ------------------------------------------------------------------ sites */

export interface SiteRef {
  /** Case- and space-insensitive, so "Left Glute" and "left glute" group. */
  key: string;
  /** As the person typed it, most recently. Never re-cased. */
  label: string;
}

/** Position and site joined as typed ("left glute"). A position alone is not a
 *  place on the body, so it counts as no site. */
export function siteOf(shot: ShotEntry): SiteRef | null {
  const site = shot.injectionSite?.trim();
  if (!site) return null;
  const label = [shot.injectionSitePosition?.trim(), site]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
  return { key: label.toLowerCase(), label };
}

/** Every site used, once each, in a fixed alphabetical order. Fixed because a
 *  chart that reorders itself as data changes was found confusing. */
export function sitesUsed(shots: readonly ShotEntry[]): SiteRef[] {
  const byKey = new Map<string, SiteRef>();
  for (const s of shots) {
    const ref = siteOf(s);
    if (ref) byKey.set(ref.key, ref); // later shots overwrite: latest typing wins
  }
  return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const MIN_ROTATION = 4;
const MAX_ROTATION = 12;

/** The recent shots the rotation grid shows, oldest first: two per site used,
 *  between 4 and 12, and never more than there are. */
export function rotationShots(shots: readonly ShotEntry[]): ShotEntry[] {
  const sited = shots.filter((s) => siteOf(s) !== null);
  const n = Math.min(
    MAX_ROTATION,
    Math.max(MIN_ROTATION, 2 * sitesUsed(sited).length),
  );
  return sited.slice(-n);
}

export function rotationCaption(count: number): string {
  return count === 1
    ? "Your last shot."
    : `Your last ${count} shots, newest on the right.`;
}

/** "Your last shot site was the right thigh, on Dec 9." Null with no site. */
export function lastSiteSentence(
  shots: readonly ShotEntry[],
  today: string,
): string | null {
  for (let i = shots.length - 1; i >= 0; i--) {
    const ref = siteOf(shots[i]);
    if (ref) {
      return `Your last shot site was the ${ref.label}, on ${formatDateForDisplay(
        shots[i].date,
        today,
      )}.`;
    }
  }
  return null;
}

/* --------------------------------------------- pain, lumps, soreness by site */

export interface SiteMeasure {
  id: "pain" | "lump" | "sore";
  /** The key's label, and the bar's accessible name. */
  label: string;
  /** "the most pain" — the noun in the headline. */
  noun: string;
  colour: string;
  /** Whether this shot answered the question at all. */
  answered: (s: ShotEntry) => boolean;
  /** Whether the answer counts. Only asked of answered shots. */
  counts: (s: ShotEntry) => boolean;
  /** The verb phrase after "N of M shots". */
  verb: (plural: boolean) => string;
}

/** In a fixed order, with colours validated as a set for this dark surface. */
export const SITE_MEASURES: readonly SiteMeasure[] = [
  {
    id: "pain",
    label: "Moderate/severe pain",
    noun: "pain",
    colour: "#338ced",
    answered: (s) => isPainLevel(s.pain),
    counts: (s) => s.pain === "moderate" || s.pain === "severe",
    verb: () => "had moderate or severe pain",
  },
  {
    id: "lump",
    label: "Lump",
    noun: "lumps",
    colour: "#e76624",
    answered: (s) => typeof s.afterLump === "boolean",
    counts: (s) => s.afterLump === true,
    verb: () => "left a lump",
  },
  {
    id: "sore",
    label: "Sore for days",
    noun: "soreness",
    colour: "#00a888",
    answered: (s) => isSorenessDuration(s.afterSoreness),
    counts: (s) =>
      s.afterSoreness === "several-days" || s.afterSoreness === "week-plus",
    verb: (plural) => (plural ? "were sore for days" : "was sore for days"),
  },
];

export interface SiteStat {
  yes: number;
  total: number;
}

export function siteStats(
  shots: readonly ShotEntry[],
  key: string,
  m: SiteMeasure,
): SiteStat {
  const here = shots.filter((s) => siteOf(s)?.key === key && m.answered(s));
  return { yes: here.filter(m.counts).length, total: here.length };
}

/** Measures with at least one answer among these shots, in fixed order. */
export function measuresAnswered(
  shots: readonly ShotEntry[],
): SiteMeasure[] {
  return SITE_MEASURES.filter((m) => shots.some(m.answered));
}

/** "2 of 5 shots had moderate or severe pain." */
export function measureSentence(m: SiteMeasure, yes: number, total: number): string {
  const plural = total !== 1;
  return `${yes} of ${total} ${plural ? "shots" : "shot"} ${m.verb(plural)}.`;
}

const listJoin = (a: string[]) =>
  a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0];

/**
 * "Your right glute had the most pain and soreness. Your left glute had the
 * most lumps." A site is named for a measure only when it alone has the
 * highest share, and only when that share is above zero. With a single site
 * there is nothing to compare, so it says the counts instead.
 */
export function siteHeadline(shots: readonly ShotEntry[]): string {
  const used = sitesUsed(shots);
  const sited = shots.filter((s) => siteOf(s) !== null);
  const ms = measuresAnswered(sited);
  if (used.length < 2) {
    return ms
      .map((m) => {
        const a = sited.filter(m.answered);
        return measureSentence(m, a.filter(m.counts).length, a.length);
      })
      .join(" ");
  }
  const winners = new Map<string, string[]>(); // site key -> nouns
  for (const m of ms) {
    const rates = used.map((u) => {
      const st = siteStats(sited, u.key, m);
      return { u, rate: st.total ? st.yes / st.total : 0 };
    });
    const best = Math.max(...rates.map((r) => r.rate));
    if (best <= 0) continue;
    const top = rates.filter((r) => r.rate === best);
    if (top.length !== 1) continue;
    const key = top[0].u.key;
    winners.set(key, [...(winners.get(key) ?? []), m.noun]);
  }
  if (winners.size === 0) return "No shot site stood out.";
  return [...winners.entries()]
    .map(([key, nouns]) => {
      const label = used.find((u) => u.key === key)!.label;
      return `Your ${label} had the most ${listJoin(nouns)}.`;
    })
    .join(" ");
}

/* -------------------------------------------------------------------- dose */

const hasDose = (s: ShotEntry): s is ShotEntry & { doseMg: number } =>
  typeof s.doseMg === "number";

/** "Your current dose is 60 mg, changed from 50 mg on Nov 8." Null when no
 *  shot has a dose. Shots without one are skipped, never read as a change. */
export function doseHeadline(
  shots: readonly ShotEntry[],
  today: string,
): string | null {
  const dosed = shots.filter(hasDose);
  if (dosed.length === 0) return null;
  const cur = dosed[dosed.length - 1].doseMg;
  for (let i = dosed.length - 1; i > 0; i--) {
    if (dosed[i].doseMg !== dosed[i - 1].doseMg) {
      return `Your current dose is ${cur} mg, changed from ${
        dosed[i - 1].doseMg
      } mg on ${formatDateForDisplay(dosed[i].date, today)}.`;
    }
  }
  return `Your current dose is ${cur} mg.`;
}

export function doseReadout(shot: ShotEntry, today: string): string {
  const date = formatDateForDisplay(shot.date, today);
  return hasDose(shot)
    ? `${date}: ${shot.doseMg} mg.`
    : `${date}: no dose entered.`;
}
