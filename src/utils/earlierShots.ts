// src/utils/earlierShots.ts
//
// Shots logged before there was a schedule have no planned day, so they never
// reach the timing chart. This works out the day each would have had.
import type { ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import {
  anchorReferenceDate,
  effectiveScheduleMode,
  establishAnchor,
  planShot,
} from "./schedule";
import { todayLocalISO } from "./datetime";
import { sortShots } from "./shotQuery";

/** The date the weeks are counted from: the one already saved, or one hung off
 *  the most recent shot taken, for the reason schedule.ts gives: it is the
 *  likeliest to be on the schedule just set. Whoever saves the planned days
 *  must save this too, or the next shot logged starts a different count. */
export function earlierShotsAnchor(
  shots: ShotEntry[],
  profile: Profile,
  today: string = todayLocalISO(),
): string | undefined {
  if (effectiveScheduleMode(profile) !== "grid") return undefined;
  if (profile.scheduleAnchor) return profile.scheduleAnchor;
  const oldest = sortShots(shots, "oldest")[0];
  if (!oldest || profile.intervalDays === undefined) return undefined;
  return (
    establishAnchor(
      anchorReferenceDate(oldest.date, shots, today),
      profile.shotDays ?? [],
      profile.intervalDays,
    ) ?? undefined
  );
}

/** The planned day for each shot that has none, by id. It only ever fills a
 *  blank: a planned day already on a shot is frozen (see schedule.ts). */
export function planEarlierShots(
  shots: ShotEntry[],
  profile: Profile,
  today: string = todayLocalISO(),
): Map<string, string> {
  const plans = new Map<string, string>();
  if (effectiveScheduleMode(profile) === "none") return plans;
  const inOrder = sortShots(shots, "oldest");
  // One grid for all of them.
  const scheduleAnchor = earlierShotsAnchor(shots, profile, today);
  inOrder.forEach((shot) => {
    if (shot.plannedFor) return;
    const { plannedFor } = planShot({
      date: shot.date,
      // From an earlier DAY: counting the second shot of a split dose from the
      // first would call it a whole interval early.
      previousShotDate: inOrder.filter((s) => s.date < shot.date).at(-1)?.date,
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

/** Planned days this person added to earlier shots, by shot id. Undefined where
 *  the schedule currently gives that shot none. */
export type AddedPlans = ReadonlyMap<string, string | undefined>;

/** Take back the days that were added, and work them out again for `profile`.
 *  A shot whose planned day has changed since (edited by hand, or restored from
 *  a backup) is no longer ours to touch. */
export function replanAdded(
  shots: ShotEntry[],
  added: AddedPlans,
  profile: Profile,
): { shots: ShotEntry[]; added: AddedPlans } {
  const ours = shots
    .filter((s) => added.has(s.id) && s.plannedFor === added.get(s.id))
    .map((s) => s.id);
  const blank = withoutPlans(shots, ours);
  const all = planEarlierShots(blank, profile);
  const plans = new Map([...all].filter(([id]) => ours.includes(id)));
  return {
    shots: withPlans(blank, plans),
    added: new Map(ours.map((id) => [id, plans.get(id)])),
  };
}
