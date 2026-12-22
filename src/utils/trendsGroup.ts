// src/utils/trendsGroup.ts
// What a callout says when several shots share one spot on a chart: a title
// with what they have in common, then a line for each shot.
import type { ShotEntry } from "../types/shot";
import { formatDateForDisplay, formatTimeForDisplay } from "./datetime";
import { timingPhrase, type TimingPoint } from "./trends";
import { moodPhrase } from "./trendsFields";

export interface GroupText {
  title: string;
  /** One per shot, in the order given. */
  labels: string[];
}

const NTH = ["First shot", "Second shot", "Third shot", "Fourth shot"];

/** "9:00 AM", or the shot's place in the day when its time can't tell it apart. */
const names = (shots: readonly ShotEntry[]) =>
  shots.map((s, i) =>
    s.time && shots.filter((o) => o.time === s.time).length === 1
      ? formatTimeForDisplay(s.time)
      : (NTH[i] ?? `Shot ${i + 1}`),
  );

const lead = (shots: readonly ShotEntry[], today: string) =>
  `${formatDateForDisplay(shots[0].date, today)}: ${shots.length} shots`;

/** Same-day shots with one dose, or with none: "Dec 9: 2 shots, 25 mg each." */
export function doseGroup(shots: readonly ShotEntry[], today: string): GroupText {
  const mg = shots[0].doseMg;
  const dose = typeof mg === "number" ? `${mg}\u00a0mg each` : "no dose entered";
  return { title: `${lead(shots, today)}, ${dose}.`, labels: names(shots) };
}

/**
 * Same-day shots the same distance from their planned day. Mood and energy are
 * said per shot: a day's second shot is never asked about them, so one line for
 * both would claim an answer nobody gave.
 */
export function timingGroup(points: readonly TimingPoint[], today: string): GroupText {
  const shots = points.map((p) => p.shot);
  const who = names(shots);
  return {
    title: `${lead(shots, today)}, ${timingPhrase(points[0].daysFrom)}.`,
    labels: shots.map((s, i) => `${who[i]}: ${moodPhrase(s)}`),
  };
}
