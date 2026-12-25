// src/utils/trendsSites.ts
// Selectors and sentences for the second set of Trends charts: where shots
// went (the last site, shown on Home), how each site settled (pain, lumps, soreness), and dose.
// Pure and unit-tested, like utils/trends.ts, so the wording is pinned.
import type { ShotEntry } from "../types/shot";
import { isPainLevel, isSiteBleed, isSorenessDuration } from "../types/shot";
import { formatDateForDisplay } from "./datetime";
import { daysBetweenCivil } from "./milestones";
import { previousShotQuestions } from "./soreness";
import { sortShots } from "./shotQuery";
import { countOfShots } from "./trends";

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

export interface SiteColumn extends SiteRef {
  /** The position as typed ("left"), or "" when none was given. */
  side: string;
  /** No position, in a place where other shots have one. These are kept in
   *  their own column: they could belong to either side, and dropping them
   *  would hide shots (Alec, 2026-12-23). */
  noPosition: boolean;
}

export interface SitePlace {
  /** The place on the body, as typed most recently ("stomach"). */
  name: string;
  sites: SiteColumn[];
}

const tidy = (t: string | undefined) => (t ?? "").trim().replace(/\s+/g, " ");

/** The sites used, grouped by the place on the body they belong to. Places and
 *  sides are alphabetical, for the reason `sitesUsed` gives, with the shots
 *  that have no position last. */
export function sitePlaces(shots: readonly ShotEntry[]): SitePlace[] {
  const places = new Map<string, SitePlace>();
  for (const ref of sitesUsed(shots)) {
    const here = shots.filter((s) => siteOf(s)?.key === ref.key);
    // "left thigh" typed as the site is the same column as "left" and "thigh",
    // so a shot that split them says which part is the place.
    const from = here.filter((s) => tidy(s.injectionSitePosition)).at(-1) ?? here.at(-1)!;
    const name = tidy(from.injectionSite);
    const key = name.toLowerCase();
    if (!places.has(key)) {
      const latest = shots.filter((s) => tidy(s.injectionSite).toLowerCase() === key).at(-1);
      places.set(key, { name: tidy(latest?.injectionSite), sites: [] });
    }
    places.get(key)!.sites.push({
      ...ref,
      side: tidy(from.injectionSitePosition),
      noPosition: false,
    });
  }
  const all = [...places.values()];
  for (const p of all) {
    if (p.sites.length > 1) {
      p.sites = p.sites.map((s) => ({ ...s, noPosition: s.side === "" }));
    }
    p.sites.sort(
      (a, b) =>
        Number(a.noPosition) - Number(b.noPosition) ||
        a.side.toLowerCase().localeCompare(b.side.toLowerCase()),
    );
  }
  return all.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

/** "Your last shot was on Dec 17, in your right thigh." for Home: the most
 *  recent shot by date and time, its date without this year's year, and its
 *  site when THAT shot has one. An older shot's site is never offered in its
 *  place, since the line is about the last shot. Null with no shots. */
export function lastShotSentence(
  shots: readonly ShotEntry[],
  today: string,
): string | null {
  const latest = sortShots([...shots], "newest")[0];
  if (!latest) return null;
  const date = formatDateForDisplay(latest.date, today);
  const ref = siteOf(latest);
  return ref
    ? `Your last shot was on ${date}, in your ${ref.label}.`
    : `Your last shot was on ${date}.`;
}

/* ----------------------------------- pain, bleeding, lumps, soreness by site */

export interface SiteMeasure {
  id: "pain" | "bled" | "lump" | "sore";
  /** The key's label, and the bar's accessible name. */
  label: string;
  /** What the chart is about, in hints: "comparing pain and bleeding". */
  noun: string;
  /** The headline's name for it, when `noun` would claim more than `counts`
   *  counts. */
  headline?: string;
  /** Whether that noun takes "were" on its own ("Lumps were", "Pain was"). */
  plural: boolean;
  /** "the injection pain question" — what a hint asks you to answer. */
  question: string;
  colour: string;
  /** Whether this shot answered the question at all. */
  answered: (s: ShotEntry) => boolean;
  /** Whether the answer counts. Only asked of answered shots. */
  counts: (s: ShotEntry) => boolean;
  /** The verb phrase after "N of M shots". */
  verb: (plural: boolean) => string;
}

/** In a fixed order. Each colour is a theme token (--site-*), with its own
 *  step for light and dark, validated as a set on each theme's card (dataviz
 *  validator, all pairs, 2026-12-20; bleeding red and lump moss added
 *  2026-12-25). Orange is "felt off" in Trends, blue "felt fine", teal
 *  cramping and brown the opt-in bleeding, each with its own key or
 *  title. In dark mode the bleeding red sits near that orange and brown: a red
 *  far enough from the pain pink beside it, and bright enough to see on the
 *  shaded box, has nowhere else to go. */
export const SITE_MEASURES: readonly SiteMeasure[] = [
  {
    id: "pain",
    label: "Moderate/severe pain",
    noun: "pain",
    plural: false,
    question: "injection pain",
    colour: "var(--site-pain)",
    answered: (s) => isPainLevel(s.pain),
    counts: (s) => s.pain === "moderate" || s.pain === "severe",
    verb: () => "had moderate or severe pain",
  },
  {
    id: "bled",
    label: "Bled more than a drop",
    noun: "bleeding",
    // Plain "bleeding" would leave out a shot site that always bleeds a drop
    // (Alec, 2026-12-25).
    headline: "bleeding more than a drop",
    plural: false,
    question: "shot site bleeding",
    colour: "var(--site-bled)",
    answered: (s) => isSiteBleed(s.siteBleed),
    // A drop is ordinary, so only more than that is worth comparing.
    counts: (s) => s.siteBleed === "more",
    verb: () => "bled more than a drop",
  },
  {
    id: "lump",
    label: "Lump",
    noun: "lumps",
    plural: true,
    question: "lump",
    colour: "var(--site-lump)",
    answered: (s) => typeof s.afterLump === "boolean",
    counts: (s) => s.afterLump === true,
    verb: () => "left a lump",
  },
  {
    id: "sore",
    label: "Sore for days",
    noun: "soreness",
    plural: false,
    question: "soreness",
    colour: "var(--site-sore)",
    answered: (s) => isSorenessDuration(s.afterSoreness),
    counts: (s) =>
      s.afterSoreness === "several-days" || s.afterSoreness === "week-plus",
    verb: (plural) => (plural ? "were sore for days" : "was sore for days"),
  },
];

/**
 * The card's two charts, top to bottom: how the injection went, then how the
 * shot site settled. Two bars a side stay readable on a phone where four don't,
 * and the pairs are asked at the same time as each other (Alec, 2026-12-25).
 */
const SITE_CHARTS: readonly (readonly SiteMeasure["id"][])[] = [
  ["pain", "bled"],
  ["lump", "sore"],
];

/** These measures, split into the charts that draw them. */
export function siteCharts(ms: readonly SiteMeasure[]): SiteMeasure[][] {
  return SITE_CHARTS.map((ids) => ms.filter((m) => ids.includes(m.id))).filter(
    (chart) => chart.length > 0,
  );
}

/** Names one of the two charts, the same whichever of its questions have
 *  answers. */
export const siteChartId = (chart: readonly SiteMeasure[]): string =>
  (SITE_CHARTS.find((ids) => ids.includes(chart[0].id)) ?? []).join("-");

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

/**
 * Whether the log sheet has had the chance to ask how one of `about` settled.
 * It asks about a shot's soreness and lump on the NEXT shot's sheet, so the
 * first shot on its own could never have answered them, nor could one followed
 * the same day or within the days `previousShotQuestions` rules out.
 *
 * Measured between the two shots, where the log sheet measures up to today. The
 * two agree when a shot is logged on the day it was taken. For shots a day or
 * two apart, up to today would say yes a few days later, and the hint would
 * promise a question that logging never shows. A backfilled pair that close
 * gets no hint, which only leaves something unsaid.
 */
function settlingWasAsked(
  about: readonly ShotEntry[],
  shots: readonly ShotEntry[],
): boolean {
  const ids = new Set(about.map((s) => s.id));
  const ordered = sortShots([...shots], "oldest");
  return ordered.some((prev, i) => {
    const next = ordered[i + 1];
    return (
      next !== undefined &&
      ids.has(prev.id) &&
      previousShotQuestions(daysBetweenCivil(prev.date, next.date)).lump
    );
  });
}

/** Asked about the shot being logged, so even a first shot can answer it. */
const asksWhenLogged = (m: SiteMeasure) => m.id === "pain" || m.id === "bled";

/** The measures the card may name or ask for: any with an answer, and any the
 *  log sheet has had the chance to ask about. A hint for a question nobody has
 *  been shown reads as something you missed (Alec, 2026-12-24). `about` is the
 *  shots the card compares, `shots` every shot in the time range. */
export function measuresOffered(
  about: readonly ShotEntry[],
  shots: readonly ShotEntry[],
): SiteMeasure[] {
  const settling = settlingWasAsked(about, shots);
  return SITE_MEASURES.filter((m) => asksWhenLogged(m) || settling || about.some(m.answered));
}

const listJoin = (a: string[], word = "and") =>
  a.length > 1 ? `${a.slice(0, -1).join(", ")} ${word} ${a[a.length - 1]}` : a[0];

const questions = (ms: readonly SiteMeasure[]) =>
  `${listJoin(ms.map((m) => m.question))} ${ms.length > 1 ? "questions" : "question"}`;

/** "a chart comparing pain and bleeding at each shot site", or "charts" when
 *  the measures are split over both. */
const comparison = (ms: readonly SiteMeasure[]) =>
  `${siteCharts(ms).length > 1 ? "charts" : "a chart"} comparing ${listJoin(
    ms.map((m) => m.noun),
  )} at each shot site`;

const headlineNoun = (m: SiteMeasure) => m.headline ?? m.noun;

const capitalize = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/** Whether a question could have been answered for a shot at this site. Pain
 *  and bleeding always could. Lumps and soreness come with the NEXT shot's form,
 *  so not for the latest shot, nor one followed too soon to tell. */
function couldAnswer(shots: readonly ShotEntry[], key: string, m: SiteMeasure): boolean {
  return (
    asksWhenLogged(m) ||
    settlingWasAsked(
      shots.filter((s) => siteOf(s)?.key === key),
      shots,
    )
  );
}

/**
 * What tapping a site says, in sentences (Alec, 2026-12-25): "Right stomach: 2
 * of 3 shots had moderate or severe pain. No shots left a lump." Counts come
 * first, then what no shot had, then what has no answer.
 *
 * Answers share a sentence only when they are about the very same shots: "1 of
 * 2 shots had pain and bled" would otherwise claim one shot did both.
 *
 * A question that couldn't have been answered yet is left out: "not answered"
 * read as a lost answer, and explaining when it will be asked was too long.
 */
export function siteReadout(
  shots: readonly ShotEntry[],
  site: SiteColumn,
  among: readonly SiteMeasure[],
): string {
  const here = shots.filter((s) => siteOf(s)?.key === site.key);
  const counted = new Map<string, { ms: SiteMeasure[]; st: SiteStat }>();
  const none: SiteMeasure[] = [];
  const unanswered: SiteMeasure[] = [];
  for (const m of among) {
    const st = siteStats(shots, site.key, m);
    if (st.total === 0) {
      if (couldAnswer(shots, site.key, m)) unanswered.push(m);
    } else if (st.yes === 0) {
      none.push(m);
    } else {
      const same = here.map((s) => (m.answered(s) ? (m.counts(s) ? "y" : "n") : "-")).join("");
      const group = counted.get(same);
      if (group) group.ms.push(m);
      else counted.set(same, { ms: [m], st });
    }
  }
  const sentences = [...counted.values()].map(({ ms, st: { yes, total } }, i) => {
    // "shots" is said once: "2 of 3 shots had ... 1 of 3 bled ..."
    const count = i === 0 ? countOfShots(yes, total) : `${yes} of ${total}`;
    return `${count} ${listJoin(ms.map((m) => m.verb(total !== 1)))}`;
  });
  if (none.length) sentences.push(`no shots ${listJoin(none.map((m) => m.verb(true)), "or")}`);
  if (unanswered.length) {
    sentences.push(`no answer for ${listJoin(unanswered.map((m) => m.noun), "or")}`);
  }
  if (sentences.length === 0) sentences.push("no answers yet");
  const said = sentences.map((t, i) => (i === 0 ? t : capitalize(t))).join(". ");
  return `${capitalize(site.label)}${site.noPosition ? " with no position" : ""}: ${said}.`;
}

/** With no answers at all: the chart or charts that will appear, and what to
 *  fill in to get them. Also said above one empty chart of the two. */
export function siteEmptySentence(needsSite: boolean, offered: readonly SiteMeasure[]): string {
  const ask = needsSite
    ? "answer those questions"
    : `answer the ${listJoin(offered.map((m) => m.question), "or")} questions`;
  return `${capitalize(comparison(offered))} ${
    siteCharts(offered).length > 1 ? "appear" : "appears"
  } here once you ${needsSite ? "add the shot site and " : ""}${ask} when you log a shot.`;
}

/**
 * The hint under the site card, worded like every other hint: what to do when
 * you log a shot, then what you get. Null when nothing is missing.
 * "Add the shot site and answer the soreness question when you log a shot to
 * see charts comparing pain, bleeding, lumps and soreness at each shot site."
 * "Answer the injection pain question when you log a shot to see pain at each
 * shot site too."
 */
export function siteHint(
  needsSite: boolean,
  offered: readonly SiteMeasure[],
  answered: readonly SiteMeasure[],
): string | null {
  const missing = offered.filter((m) => !answered.includes(m));
  const ask = missing.length ? `answer the ${questions(missing)}` : null;
  if (needsSite) {
    const todo = ask ? `Add the shot site and ${ask}` : "Add the shot site";
    return `${todo} when you log a shot to see ${comparison(offered)}.`;
  }
  if (!ask) return null;
  return `${capitalize(ask)} when you log a shot to see ${listJoin(
    missing.map((m) => m.noun),
  )} at each shot site too.`;
}

/** "2 of 5 shots had moderate or severe pain." / "No shots left a lump." */
export function measureSentence(m: SiteMeasure, yes: number, total: number): string {
  const count = countOfShots(yes, total);
  // "No shots were", even out of one.
  const plural = yes === 0 || total !== 1;
  return `${capitalize(count)} ${m.verb(plural)}.`;
}

/** "1 of 2 shots in your right glute left a lump.", when no other shot site has
 *  an answer to compare it with. */
function loneSentence(m: SiteMeasure, site: SiteColumn, { yes, total }: SiteStat): string {
  const plural = yes === 0 || total !== 1;
  const count = yes === 0 ? "No" : `${yes} of ${total}`;
  const shots = plural ? "shots" : "shot";
  const which = site.noPosition
    ? `${site.label} ${shots} with no position`
    : `${shots} in your ${site.label}`;
  return `${count} ${which} ${m.verb(plural)}.`;
}

/**
 * "Pain and soreness were most common in your right glute, and lumps in your
 * left glute." Leads with what is measured, since the chart has no title
 * (Alec, 2026-12-20), in the fixed order pain, lumps, soreness. A site is named for a measure only when it alone has the
 * highest share, and only when that share is above zero. With a single site
 * there is nothing to compare, so it says the counts instead. Shots with no
 * position, beside ones that have one, are "stomach shots with no position".
 * Only shot sites with an answer are compared: when a single one has any, it
 * can't be the "most", so its counts are said instead.
 * `among` is the chart it sits above, which is all it speaks for.
 */
export function siteHeadline(
  shots: readonly ShotEntry[],
  among: readonly SiteMeasure[] = SITE_MEASURES,
): string {
  const used = sitePlaces(shots).flatMap((p) => p.sites);
  const sited = shots.filter((s) => siteOf(s) !== null);
  const ms = measuresAnswered(sited).filter((m) => among.includes(m));
  if (used.length < 2) {
    return ms
      .map((m) => {
        const a = sited.filter(m.answered);
        return measureSentence(m, a.filter(m.counts).length, a.length);
      })
      .join(" ");
  }
  const winners = new Map<string, SiteMeasure[]>(); // site key -> measures
  const compared: SiteMeasure[] = [];
  const alone: string[] = [];
  for (const m of ms) {
    const rates = used
      .map((u) => ({ u, st: siteStats(sited, u.key, m) }))
      .filter(({ st }) => st.total > 0)
      .map(({ u, st }) => ({ u, st, rate: st.yes / st.total }));
    if (rates.length === 1) {
      alone.push(loneSentence(m, rates[0].u, rates[0].st));
      continue;
    }
    compared.push(m);
    const best = Math.max(...rates.map((r) => r.rate));
    if (best <= 0) continue;
    const top = rates.filter((r) => r.rate === best);
    if (top.length !== 1) continue;
    const key = top[0].u.key;
    winners.set(key, [...(winners.get(key) ?? []), m]);
  }
  if (compared.length === 0) return alone.join(" ");
  if (winners.size === 0) {
    return [
      `No shot site stood out for ${listJoin(compared.map(headlineNoun), "or")}.`,
      ...alone,
    ].join(" ");
  }
  // Measure first: "Pain was most common in your left thigh, and lumps and
  // soreness in your right glute." Groups follow the fixed measure order.
  const clauses = [...winners.entries()].map(([key, led], i) => {
    const site = used.find((u) => u.key === key)!;
    const where = site.noPosition ? `${site.label} shots with no position` : `your ${site.label}`;
    const subject = listJoin(led.map(headlineNoun));
    if (i > 0) return `${subject} in ${where}`;
    const verb = led.length > 1 || led[0].plural ? "were" : "was";
    return `${capitalize(subject)} ${verb} most common in ${where}`;
  });
  const last = clauses.pop()!;
  return [clauses.length ? `${clauses.join(", ")}, and ${last}.` : `${last}.`, ...alone].join(" ");
}

/* -------------------------------------------------------------------- dose */

const hasDose = (s: ShotEntry): s is ShotEntry & { doseMg: number } =>
  typeof s.doseMg === "number";

/** "Dose changed from 50 mg to 60 mg on Nov 8.", or "Dose has stayed at
 *  60 mg.", led by the measure like every chart headline. Null when no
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
      return `Dose changed from ${dosed[i - 1].doseMg}\u00a0mg to ${cur}\u00a0mg on ${formatDateForDisplay(
        dosed[i].date,
        today,
      )}.`;
    }
  }
  return `Dose has stayed at ${cur}\u00a0mg.`;
}

export function doseReadout(shot: ShotEntry, today: string): string {
  const date = formatDateForDisplay(shot.date, today);
  return hasDose(shot)
    ? `${date}: dose was ${shot.doseMg}\u00a0mg.`
    : `${date}: no dose entered.`;
}
