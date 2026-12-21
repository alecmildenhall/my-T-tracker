// src/utils/trends.ts
//
// The pure half of the Trends segment: which shots a range covers, and every
// sentence a chart leads with. Kept apart from the components so the wording —
// which Alec settled line by line in the prototype — is pinned by plain unit
// tests rather than by rendering an SVG to find it.
import {
  OFF_DAYS_PATTERNS,
  isOffDaysPattern,
  type OffDaysPattern,
  type ShotEntry,
} from "../types/shot";
import { daysFromPlanned } from "./schedule";
import { compareShotsChrono } from "./sortShots";

/** The lookback a chart covers. `all` is everything logged. */
export type TrendsRange = "3m" | "6m" | "1y" | "all";

export interface RangeOption {
  id: Exclude<TrendsRange, "all">;
  label: string;
  days: number;
}

export const RANGE_OPTIONS: readonly RangeOption[] = [
  { id: "3m", label: "3 months", days: 91 },
  { id: "6m", label: "6 months", days: 182 },
  { id: "1y", label: "1 year", days: 365 },
];

/** Whole days from `from` to `to`, both YYYY-MM-DD. NaN if either is unreadable. */
function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Ranges worth offering: only those SHORTER than what has been logged. A range
 * that reaches past the first shot shows exactly what All shows, and two
 * buttons that do the same thing make you wonder which one is wrong.
 *
 * Measured from the earliest shot whatever order the list arrives in — the
 * store keeps insertion order, and a backdated entry is inserted last.
 */
export function availableRanges(
  shots: readonly ShotEntry[],
  today: string,
): RangeOption[] {
  if (shots.length === 0) return [];
  let earliest = shots[0].date;
  for (const s of shots) if (s.date < earliest) earliest = s.date;
  const span = daysBetween(earliest, today);
  if (!Number.isFinite(span)) return [];
  return RANGE_OPTIONS.filter((r) => r.days < span);
}

/** The range actually in force: the chosen one if it is on offer, else All. */
export function effectiveRange(
  selected: TrendsRange,
  shots: readonly ShotEntry[],
  today: string,
): TrendsRange {
  if (selected === "all") return "all";
  return availableRanges(shots, today).some((r) => r.id === selected)
    ? selected
    : "all";
}

/** The shots inside a range, oldest first — the order every chart draws in. */
export function shotsInRange(
  shots: readonly ShotEntry[],
  range: TrendsRange,
  today: string,
): ShotEntry[] {
  const sorted = [...shots].sort(compareShotsChrono);
  if (range === "all") return sorted;
  const days = RANGE_OPTIONS.find((r) => r.id === range)?.days;
  if (days === undefined) return sorted;
  return sorted.filter((s) => {
    const age = daysBetween(s.date, today);
    return Number.isFinite(age) && age <= days;
  });
}

const RANGE_PHRASE: Record<Exclude<TrendsRange, "all">, string> = {
  "3m": "the last 3 months",
  "6m": "the last 6 months",
  "1y": "the last year",
};

/** "25 shots logged in the last 6 months." / "1 shot logged in total."
 *  "In total" for All (Alec, 2026-12-20): a bare "26 shots logged." did not
 *  say it was the all-time count, next to sentences that name their range. */
export function shotsLoggedSentence(count: number, range: TrendsRange): string {
  const noun = count === 1 ? "shot" : "shots";
  const where = range === "all" ? " in total" : ` in ${RANGE_PHRASE[range]}`;
  return `${count === 0 ? "No" : count} ${noun} logged${where}.`;
}

/**
 * Whether the mood question was answered "off". Three answers, not two:
 * `null` is "not answered", which must never be drawn or counted as "fine" —
 * silence is not a report that nothing happened.
 */
export function feltOff(shot: Pick<ShotEntry, "offDays">): boolean | null {
  if (!isOffDaysPattern(shot.offDays)) return null;
  return shot.offDays !== "none";
}

export interface TimingPoint {
  shot: ShotEntry;
  /** Signed days from the planned date: positive is later, negative earlier. */
  daysFrom: number;
}

/** Shots that have a planned day to measure against, oldest first. */
export function timingPoints(shots: readonly ShotEntry[]): TimingPoint[] {
  const out: TimingPoint[] = [];
  for (const shot of [...shots].sort(compareShotsChrono)) {
    const daysFrom = daysFromPlanned(shot);
    if (typeof daysFrom === "number") out.push({ shot, daysFrom });
  }
  return out;
}

/** "2 of 5 shots", "1 of 1 shot", or "no shots" when the count is zero: "0 of 1
 *  shot" was harder to read (Alec, 2026-12-21). Every count in Trends uses it. */
export function countOfShots(count: number, total: number): string {
  if (count === 0) return "no shots";
  return `${count} of ${total} ${total === 1 ? "shot" : "shots"}`;
}

/** The timing chart's headline, as a full sentence in one of three shapes. */
export function timingHeadline(points: readonly TimingPoint[]): string {
  const total = points.length;
  const on = points.filter((p) => p.daysFrom === 0).length;
  // One shot gets its own sentence: "All 1 shot" and "None of your 1 shots"
  // are what the general shapes say at n = 1, and neither is English.
  if (total === 1) {
    return on === 1
      ? "Your shot was taken on the planned day."
      : "Your shot wasn't taken on the planned day.";
  }
  if (on === total) return `All ${total} shots were taken on the planned day.`;
  if (on === 0) return "No shots were taken on the planned day.";
  return `${on} of ${total} shots were taken on the planned day.`;
}

/** "taken 2 days later than planned" — the difference, never the planned date. */
export function timingPhrase(daysFrom: number): string {
  if (daysFrom === 0) return "taken on the planned day";
  const n = Math.abs(daysFrom);
  return `taken ${n} ${n === 1 ? "day" : "days"} ${
    daysFrom > 0 ? "later" : "earlier"
  } than planned`;
}

export interface OffDaysTally {
  answered: number;
  counts: Record<OffDaysPattern, number>;
}

export function offDaysTally(shots: readonly ShotEntry[]): OffDaysTally {
  const counts = Object.fromEntries(
    OFF_DAYS_PATTERNS.map((p) => [p, 0]),
  ) as Record<OffDaysPattern, number>;
  let answered = 0;
  for (const s of shots) {
    if (!isOffDaysPattern(s.offDays)) continue;
    counts[s.offDays] += 1;
    answered += 1;
  }
  return { answered, counts };
}

const OFF_WHEN_HEADLINE: Record<Exclude<OffDaysPattern, "none">, string> = {
  "right-after": "in the days right after a shot",
  "here-and-there": "on scattered days, here and there",
  "right-before": "in the days right before a shot",
  "most-of-the-time": "on most days",
};

/** The same places, short enough to list: "here and there" would put a comma
 *  inside a list that already uses commas between its items. */
const OFF_WHEN_LISTED: Record<Exclude<OffDaysPattern, "none">, string> = {
  ...OFF_WHEN_HEADLINE,
  "here-and-there": "on scattered days",
};

/**
 * The off-days chart's headline: the most common OFF pattern, never "Not
 * really" — that answer is the absence the sentence is about. A tie names
 * every tied pattern, in the interval's time order, so the sentence never
 * picks a winner the counts don't support. The bar colors each of them.
 */
export function offDaysHeadline(tally: OffDaysTally): string {
  const off = OFF_DAYS_PATTERNS.filter(
    (p): p is Exclude<OffDaysPattern, "none"> => p !== "none" && tally.counts[p] > 0,
  );
  if (off.length === 0) return "Mood and energy didn't feel off before any shot.";
  const most = Math.max(...off.map((p) => tally.counts[p]));
  const top = off.filter((p) => tally.counts[p] === most);
  if (top.length === 1) {
    return `Mood or energy felt off most often ${OFF_WHEN_HEADLINE[top[0]]}.`;
  }
  const parts = top.map((p) => OFF_WHEN_LISTED[p]);
  const list =
    parts.length === 2
      ? `${parts[0]} and ${parts[1]}`
      : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
  return `Mood or energy felt off equally often ${list}.`;
}
