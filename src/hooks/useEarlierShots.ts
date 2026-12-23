// src/hooks/useEarlierShots.ts
//
// "Use this for my earlier shots too", under the schedule question on Home and
// in Settings, and "Add my earlier shots" in Trends. Owned by App, once, rather
// than by each screen: shots ticked on Home have to move with a schedule
// corrected in Settings, and a change has to move them at the moment it is made,
// when the checkbox may already be unmounting. A restored backup is not a
// schedule change made here, so it is never replanned.
import { useState } from "react";
import { useProfileContext } from "../context/ProfileContext";
import { useShotsContext } from "../context/ShotsContext";
import type { Profile } from "../types/profile";
import type { ShotEntry } from "../types/shot";
import {
  earlierShotsAnchor,
  planEarlierShots,
  replanAdded,
  withPlans,
  type AddedPlans,
} from "../utils/earlierShots";

export interface UseEarlierShots {
  on: boolean;
  /** How many shots the box is about. None means there is nothing to offer. */
  count: number;
  /** False when the phone refused to save it, and nothing changed. */
  setOn: (on: boolean) => boolean;
  /** Save a change to the schedule, and move the ticked shots with it. */
  changeSchedule: (patch: Partial<Profile>) => void;
  /** The shots were replaced from outside, so none of them are ours. */
  forget: () => void;
}

const NONE: AddedPlans = new Map();

/** `onReplanned` gets the shots before and after planned days on them changed,
 *  in the same order. */
export function useEarlierShots(
  onReplanned: (before: ShotEntry[], after: ShotEntry[]) => void,
): UseEarlierShots {
  const { shots, replaceAll } = useShotsContext();
  const { profile, setSchedule, setScheduleAnchor } = useProfileContext();
  // The ones ticked since the app was opened, so unticking, or changing the
  // schedule afterwards, only ever touches those.
  const [ticked, setAdded] = useState<AddedPlans>(NONE);
  // Less any since deleted, or given another planned day by hand.
  const added: AddedPlans = new Map(
    shots
      .filter((s) => ticked.has(s.id) && s.plannedFor === ticked.get(s.id))
      .map((s) => [s.id, s.plannedFor]),
  );
  // The anchor saved along with them, so unticking can take it back.
  const [anchor, setAnchor] = useState<string | undefined>();
  const on = added.size > 0;

  const saveAnchor = (next: string | undefined) => {
    setAnchor(next);
    if (next) setScheduleAnchor(next);
  };

  const save = (next: ShotEntry[]) => {
    if (!replaceAll(next)) return false;
    onReplanned(shots, next);
    return true;
  };

  const setOn = (next: boolean) => {
    if (next) {
      const plans = planEarlierShots(shots, profile);
      if (!save(withPlans(shots, plans))) return false;
      setAdded(new Map([...added, ...plans]));
      if (!profile.scheduleAnchor) saveAnchor(earlierShotsAnchor(shots, profile));
      return true;
    }
    // Planned for no schedule at all, which takes every one of them off.
    if (!save(replanAdded(shots, added, {}).shots)) return false;
    setAdded(NONE);
    if (anchor && profile.scheduleAnchor === anchor) setScheduleAnchor(undefined);
    setAnchor(undefined);
    return true;
  };

  const changeSchedule = (patch: Partial<Profile>) => {
    setSchedule(patch); // clears the saved anchor
    if (!on) return;
    const next: Profile = { ...profile, ...patch, scheduleAnchor: undefined };
    const again = replanAdded(shots, added, next);
    if (!save(again.shots)) return;
    setAdded(again.added);
    saveAnchor(again.added.size > 0 ? earlierShotsAnchor(shots, next) : undefined);
  };

  return {
    on,
    // Where each ticked shot has no plan right now (the last day was just
    // unpicked), the box stays: they are partway through changing the schedule.
    // With no schedule to use, there is nothing to ask.
    count:
      profile.scheduleMode === "none"
        ? 0
        : on
          ? added.size
          : planEarlierShots(shots, profile).size,
    setOn,
    changeSchedule,
    forget: () => {
      setAdded(NONE);
      setAnchor(undefined);
    },
  };
}
