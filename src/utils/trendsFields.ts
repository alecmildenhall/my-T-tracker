// src/utils/trendsFields.ts
//
// The pure half of bleeding and cramping in Trends, the mood and energy bar,
// and the sentence a picked shot reads as. Every string here was settled in
// the "Trends: timing, bleeding, cramping and mood" prototype (Alec,
// 2026-12-18), so they live apart from the SVG and are pinned by unit tests.
import {
  OFF_DAYS_PATTERNS,
  type OffDaysPattern,
  type ShotEntry,
} from "../types/shot";
import type { OptionalFieldDef } from "./optionalFields";
import { formatDateForDisplay } from "./datetime";
import { previousShotBefore } from "./schedule";
import { feltOff, timingPhrase, type OffDaysTally, type TimingPoint } from "./trends";

/** A field's answer as a rung: 0 for None, 1–3 as it rises. */
export type FieldLevel = 0 | 1 | 2 | 3;

/**
 * Where a shot's answer sits on its field's scale, or `null` when the field
 * was not answered. `null` is never read as 0: silence is not a report that
 * nothing happened, even though the chart draws both as no bar.
 *
 * The rung is the answer's place in the field's own list, so the scale is the
 * one the log sheet offers and cannot drift from it.
 */
export function fieldLevel(shot: ShotEntry, def: OptionalFieldDef): FieldLevel | null {
  const v = shot[def.shotKey];
  if (!def.isAnswer(v)) return null;
  const i = def.answers.findIndex((a) => a.value === v);
  return i < 0 ? null : (i as FieldLevel);
}

/** The fields, of those given, that at least one shot answers (None counts). */
export function answeredFields(
  shots: readonly ShotEntry[],
  defs: readonly OptionalFieldDef[],
): OptionalFieldDef[] {
  return defs.filter((d) => shots.some((s) => fieldLevel(s, d) !== null));
}

/**
 * "light bleeding and mild cramping", "spotting", "no bleeding or cramping".
 * Only the fields passed in: a switched-off field is not mentioned even when
 * it holds an answer. `null` when none of them was answered.
 */
export function loggedPhrase(
  shot: ShotEntry,
  defs: readonly OptionalFieldDef[],
): string | null {
  const items: { none: boolean; text: string; noun: string }[] = [];
  for (const d of defs) {
    const level = fieldLevel(shot, d);
    if (level === null) continue;
    const noun = d.name.toLowerCase();
    const value = String(shot[d.shotKey]);
    if (level === 0) items.push({ none: true, text: `no ${noun}`, noun });
    // "spotting bleeding" says the same thing twice.
    else if (value === "spotting") items.push({ none: false, text: "spotting", noun });
    else items.push({ none: false, text: `${value} ${noun}`, noun });
  }
  if (items.length === 0) return null;
  if (items.every((i) => i.none)) return `no ${items.map((i) => i.noun).join(" or ")}`;
  return items.map((i) => i.text).join(" and ");
}

const DAY = 86_400_000;
const days = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY,
  );

/**
 * What "before this shot" covers, in days: "In the 7 days since your previous
 * shot". The previous shot is the one logged right before it in the WHOLE log
 * (date, then time, then log order — the rule the log sheet asks by), so a
 * range that starts later does not shorten it. "Before this shot" when none
 * is logged; `null` for the second shot of a day, which asks nothing about the
 * days before.
 */
export function sinceLead(shot: ShotEntry, all: readonly ShotEntry[]): string | null {
  const list = all.some((s) => s.id === shot.id) ? [...all] : [...all, shot];
  const prev = previousShotBefore(shot.date, list, shot.id);
  if (!prev) return "Before this shot";
  const n = days(prev.date, shot.date);
  if (!(n > 0)) return null;
  return n === 1
    ? "In the day since your previous shot"
    : `In the ${n} days since your previous shot`;
}

const OFF_WHEN: Record<Exclude<OffDaysPattern, "none">, string> = {
  "right-after": "right after the previous shot",
  "here-and-there": "here and there",
  "right-before": "in the last few days",
  "most-of-the-time": "most days",
};

/**
 * A picked dot on the timing chart, as one paragraph: "Dec 13: taken 4 days
 * later than planned. In the 11 days since your previous shot, mood and
 * energy felt fine, with heavy bleeding and moderate cramping."
 *
 * Measures and never grades ("later", not "late"), gives the difference and
 * never the planned date, and says so when mood and energy weren't answered —
 * the grey dot means a shot was logged without them.
 */
export function timingReadoutFull(
  point: TimingPoint,
  defs: readonly OptionalFieldDef[],
  all: readonly ShotEntry[],
  today: string,
): string {
  const shot = point.shot;
  const off = feltOff(shot);
  const mood =
    off === null
      ? null
      : off
        ? `mood or energy felt off ${OFF_WHEN[shot.offDays as Exclude<OffDaysPattern, "none">]}`
        : "mood and energy felt fine";
  const logged = loggedPhrase(shot, defs);
  const lead = sinceLead(shot, all);
  let before = "";
  if (lead && mood && logged) before = ` ${lead}, ${mood}, with ${logged}.`;
  else if (lead && mood) before = ` ${lead}, ${mood}.`;
  else if (lead && logged) before = ` ${lead}, you logged ${logged}.`;
  const missing = off === null ? " Mood and energy weren't answered." : "";
  return `${formatDateForDisplay(shot.date, today)}: ${timingPhrase(point.daysFrom)}.${before}${missing}`;
}

/**
 * A picked shot on the bleeding and cramping card (no rhythm): "Dec 13: in
 * the 11 days since your previous shot, you logged light bleeding." Names the
 * fields that went unanswered rather than leaving a blank.
 */
export function fieldsReadout(
  shot: ShotEntry,
  defs: readonly OptionalFieldDef[],
  all: readonly ShotEntry[],
  today: string,
): string {
  const date = formatDateForDisplay(shot.date, today);
  const logged = loggedPhrase(shot, defs);
  if (logged === null) {
    const names = defs.map((d) => d.name.toLowerCase()).join(" and ");
    return `${date}: ${names} ${defs.length > 1 ? "weren't" : "wasn't"} answered for this shot.`;
  }
  const lead = sinceLead(shot, all);
  if (!lead) return `${date}: you logged ${logged} before this shot.`;
  return `${date}: ${lead.charAt(0).toLowerCase()}${lead.slice(1)}, you logged ${logged}.`;
}

export type SegmentTone = "top" | "rest" | "fine";

export interface OffDaysSegment {
  pattern: OffDaysPattern;
  label: string;
  count: number;
  tone: SegmentTone;
}

const SEGMENT_LABEL: Record<OffDaysPattern, string> = {
  "right-after": "Right after",
  "here-and-there": "Here and there",
  "right-before": "Right before",
  "most-of-the-time": "Most days",
  none: "Felt fine",
};

/**
 * The mood and energy bar's parts: only the off answers given, most common
 * first (ties in the interval's own order), the first one emphasised. "Felt
 * fine" joins last only when asked — for someone with no timing chart, where
 * this card is the only place mood shows. Empty when no answer was off: a bar
 * of one part would be a chart of nothing.
 */
export function offDaysSegments(
  tally: OffDaysTally,
  includeFine: boolean,
): OffDaysSegment[] {
  const order = OFF_DAYS_PATTERNS.filter((p) => p !== "none");
  const off = order
    .filter((p) => tally.counts[p] > 0)
    // Array sort is stable, so a tie keeps the interval's own order.
    .sort((a, b) => tally.counts[b] - tally.counts[a]);
  if (off.length === 0) return [];
  // Every answer tied for most common is orange, since the headline names
  // them all; marking only the first would pick a winner the data doesn't.
  const most = tally.counts[off[0]];
  const segs: OffDaysSegment[] = off.map((p) => ({
    pattern: p,
    label: SEGMENT_LABEL[p],
    count: tally.counts[p],
    tone: tally.counts[p] === most ? "top" : "rest",
  }));
  if (includeFine && tally.counts.none > 0) {
    segs.push({ pattern: "none", label: SEGMENT_LABEL.none, count: tally.counts.none, tone: "fine" });
  }
  return segs;
}

/**
 * A strip's name. Under the timing dots a shot is picked, so "this shot" is
 * clear (Alec kept it); on the card without a rhythm there is no picked shot
 * to point at, so each bar is "each shot".
 */
export function stripLabel(def: OptionalFieldDef, tracking: boolean): string {
  return `${def.name} before ${tracking ? "this" : "each"} shot`;
}

/** "Cramping shows up…" / "Bleeding and cramping show up…" — a field that is
 *  on but has no answer in view. */
export function waitingLine(defs: readonly OptionalFieldDef[]): string {
  const names = defs.map((d, i) => (i === 0 ? d.name : d.name.toLowerCase())).join(" and ");
  return defs.length > 1
    ? `${names} show up here once you answer them when you log a shot.`
    : `${names} shows up here once you answer it when you log a shot.`;
}
