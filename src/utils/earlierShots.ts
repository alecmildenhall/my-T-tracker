// src/utils/earlierShots.ts
//
// Shots logged before there was a schedule have no planned day, so they never
// reach the timing chart. This works out the day each would have had.
import type { ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { effectiveScheduleMode, establishAnchor, planShot } from "./schedule";
import { sortShots } from "./shotQuery";

/** The planned day for each shot that has none, by id. It only ever fills a
 *  blank: a planned day already on a shot is frozen (see schedule.ts). */
export function planEarlierShots(
  shots: ShotEntry[],
  profile: Profile,
): Map<string, string> {
  const plans = new Map<string, string>();
  if (effectiveScheduleMode(profile) === "none") return plans;
  const inOrder = sortShots(shots, "oldest");
  const latest = inOrder.at(-1);
  if (!latest || profile.intervalDays === undefined) return plans;
  // One grid for all of them, hung off the most recent shot for the reason
  // schedule.ts gives: it is the likeliest to be on the schedule just set.
  const scheduleAnchor =
    profile.scheduleAnchor ??
    establishAnchor(latest.date, profile.shotDays ?? [], profile.intervalDays) ??
    undefined;
  inOrder.forEach((shot, i) => {
    if (shot.plannedFor) return;
    const { plannedFor } = planShot({
      date: shot.date,
      previousShotDate: inOrder[i - 1]?.date,
      profile: { ...profile, scheduleAnchor },
    });
    if (plannedFor) plans.set(shot.id, plannedFor);
  });
  return plans;
}

/** The shots with those planned days on them. */
export const withPlans = (
  shots: ShotEntry[],
  plans: Map<string, string>,
): ShotEntry[] =>
  shots.map((s) =>
    plans.has(s.id) ? { ...s, plannedFor: plans.get(s.id) } : s,
  );

/** The shots with the planned day taken off the ones named. */
export const withoutPlans = (
  shots: ShotEntry[],
  ids: readonly string[],
): ShotEntry[] =>
  shots.map((s) => {
    if (!ids.includes(s.id)) return s;
    const next = { ...s };
    delete next.plannedFor;
    return next;
  });
