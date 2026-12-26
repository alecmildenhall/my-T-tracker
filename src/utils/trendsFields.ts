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
 * "light menstrual bleeding and mild cramping", "spotting", "no spotting,
 * menstrual bleeding or cramping".
 * Only the fields passed in: a switched-off field is not mentioned even when
 * it holds an answer. `null` when none of them was answered.
 */
export function loggedPhrase(
  shot: ShotEntry,
  defs: readonly OptionalFieldDef[],
): string | null {
  const items: { none: boolean; text: string; def: OptionalFieldDef }[] = [];
  for (const d of defs) {
    const level = fieldLevel(shot, d);
    if (level === null) continue;
    const value = String(shot[d.shotKey]);
    if (level === 0) items.push({ none: true, text: `no ${d.chartName.toLowerCase()}`, def: d });
    // "spotting bleeding" says the same thing twice.
    else if (value === "spotting") items.push({ none: false, text: "spotting", def: d });
    else items.push({ none: false, text: `${value} ${d.chartNoun}`, def: d });
  }
  if (items.length === 0) return null;
  if (items.every((i) => i.none)) {
    const kinds = items.flatMap((i) => i.def.chartName.toLowerCase().split(" or "));
    return `no ${kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}` : kinds[0]}`;
  }
  // What happened comes first: "no spotting or menstrual bleeding and mild
  // cramping" can be read as no cramping either.
  return [...items.filter((i) => !i.none), ...items.filter((i) => i.none)]
    .map((i) => i.text)
    .join(" and ");
}

const shotsWord = (n: number) => (n === 1 ? "shot" : "shots");

/** How mood and energy were before a shot, worded the same in every callout. */
export function moodPhrase(shot: ShotEntry): string {
  const off = feltOff(shot);
  if (off === null) return "mood and energy weren't answered";
  return off
    ? "mood or energy felt off before it"
    : "mood and energy felt fine before it";
}

/**
 * A picked dot on the timing chart: "Dec 13: taken 4 days later than planned.
 * Mood or energy felt off before it." Measures and never grades ("later", not
 * "late"), gives the difference and never the planned date, and says so when
 * mood and energy weren't answered, which is what a grey dot means.
 */
export function timingCallout(point: TimingPoint, today: string): string {
  const mood = moodPhrase(point.shot);
  return `${formatDateForDisplay(point.shot.date, today)}: ${timingPhrase(point.daysFrom)}. ${mood[0].toUpperCase()}${mood.slice(1)}.`;
}

/**
 * A picked shot on the bleeding and cramping card (no rhythm): "Dec 13: light
 * menstrual bleeding and mild cramping." Names the fields that went unanswered rather
 * than leaving a blank.
 */
export function fieldsCallout(
  shot: ShotEntry,
  defs: readonly OptionalFieldDef[],
  today: string,
): string {
  return `${formatDateForDisplay(shot.date, today)}: ${fieldsClause(shot, defs)}`;
}

/** "light menstrual bleeding and mild cramping." / "cramping wasn't answered." */
function fieldsClause(shot: ShotEntry, defs: readonly OptionalFieldDef[]): string {
  const logged = loggedPhrase(shot, defs);
  if (logged !== null) return `${logged}.`;
  const names = charted(defs);
  return `${names} ${defs.length > 1 ? "weren't" : "wasn't"} answered.`;
}

/**
 * The same as a sentence on its own: "Light menstrual bleeding and mild cramping." The
 * timing slider speaks it after its callout, because the strips under the
 * dots draw it and SVG bars say nothing to a screen reader. The visible
 * callout leaves it out, since the strips show it.
 */
export function fieldsSentence(shot: ShotEntry, defs: readonly OptionalFieldDef[]): string {
  const c = fieldsClause(shot, defs);
  return c.charAt(0).toUpperCase() + c.slice(1);
}

/**
 * The sentence above a strip, leading with the field (Alec, 2026-12-20: never
 * "You logged"): "Spotting or menstrual bleeding logged before 14 of 26 shots,
 * mostly spotting."
 * Counts only the shots that answered it; names the most common answer only
 * when one answer leads. `null` when nobody answered it.
 */
export function fieldSummary(
  shots: readonly ShotEntry[],
  def: OptionalFieldDef,
): string | null {
  const levels = shots
    .map((s) => fieldLevel(s, def))
    .filter((l): l is FieldLevel => l !== null);
  if (levels.length === 0) return null;
  const n = levels.length;
  const logged = levels.filter((l) => l > 0);
  if (logged.length === 0) {
    const of = n === 1 ? "1 shot" : `any of ${n} shots`;
    return `No ${def.chartName.toLowerCase()} logged before ${of}.`;
  }
  const counts = [1, 2, 3].map((lv) => logged.filter((l) => l === lv).length);
  const most = Math.max(...counts);
  const leaders = counts.flatMap((c, i) => (c === most ? [i + 1] : []));
  const mostly =
    leaders.length === 1 ? `, mostly ${def.answers[leaders[0]].label.toLowerCase()}` : "";
  return `${def.chartName} logged before ${logged.length} of ${n} ${shotsWord(n)}${mostly}.`;
}

export type SegmentTone = "top" | "rest";

export interface OffDaysSegment {
  pattern: OffDaysPattern;
  label: string;
  count: number;
  tone: SegmentTone;
}

const SEGMENT_LABEL: Record<Exclude<OffDaysPattern, "none">, string> = {
  "right-after": "Right after",
  "here-and-there": "Here and there",
  "right-before": "Right before",
  "most-of-the-time": "Most days",
};

/** The columns' names in their fixed order, for the chart with no answers. */
export const EMPTY_ANSWER_LABELS: readonly string[] = OFF_DAYS_PATTERNS.flatMap(
  (p) => (p === "none" ? [] : [SEGMENT_LABEL[p]]),
);

/**
 * The mood and energy columns: every off answer in the interval's order, the
 * most common emphasised (all of them on a tie). Never a "Felt fine" column,
 * with or without a rhythm (Alec, 2026-12-19): the chart compares when the
 * off days fell, the same chart for everyone. Empty when no answer was off:
 * there is nothing to compare.
 */
export function offDaysSegments(tally: OffDaysTally): OffDaysSegment[] {
  // Fixed order through the interval, zeros included, so a column never moves
  // when the counts change (reordering confused Alec on the site chart).
  const off = OFF_DAYS_PATTERNS.filter((p): p is Exclude<OffDaysPattern, "none"> => p !== "none");
  const most = Math.max(...off.map((p) => tally.counts[p]));
  if (most === 0) return [];
  // Every answer tied for most common is orange, since the headline names
  // them all; marking only the first would pick a winner the data doesn't.
  const segs: OffDaysSegment[] = off.map((p) => ({
    pattern: p,
    label: SEGMENT_LABEL[p],
    count: tally.counts[p],
    tone: tally.counts[p] === most ? "top" : "rest",
  }));
  return segs;
}

/** A strip's name, on the card without a rhythm. The headline above it already
 *  says "before", and there is no room for that here on a phone. */
export function stripLabel(def: OptionalFieldDef): string {
  return def.chartName;
}

const andList = (a: string[]) =>
  a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0];

/** The questions as the log sheet words them, and what the charts call them. */
const asked = (defs: readonly OptionalFieldDef[]) =>
  andList(defs.map((d) => d.name.toLowerCase()));
const charted = (defs: readonly OptionalFieldDef[]) =>
  andList(defs.map((d) => d.chartName.toLowerCase()));

/** "Answer the cramping question when you log a shot to see cramping here." —
 *  under a chart, for a field that is on but has no answer in view. Worded
 *  like every other hint: what to do when you log a shot, then what you get. */
export function waitingLine(defs: readonly OptionalFieldDef[]): string {
  const q = defs.length > 1 ? "questions" : "question";
  return `Answer the ${asked(defs)} ${q} when you log a shot to see ${charted(defs)} here.`;
}

/** The fields card with nothing to draw: names the chart, like the other
 *  empty cards. */
export function emptyFieldsLine(defs: readonly OptionalFieldDef[]): string {
  const q = defs.length > 1 ? "questions" : "question";
  return `A chart of your ${charted(defs)} before each shot appears here once you answer the ${asked(defs)} ${q} when you log a shot.`;
}
