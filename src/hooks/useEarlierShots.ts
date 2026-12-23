// src/hooks/useEarlierShots.ts
//
// "Use this for my earlier shots too", under the schedule question on Home and
// in Settings. Owned by the screen rather than the checkbox, because a schedule
// change has to move the ticked shots at the moment it is made: a number typed
// just before leaving is saved while the checkbox is already unmounting. That
// also means a restored backup, which is not a schedule change made here, is
// never replanned.
import { useState } from "react";
import { useProfileContext } from "../context/ProfileContext";
import { useShotsContext } from "../context/ShotsContext";
import type { Profile } from "../types/profile";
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
  setOn: (on: boolean) => void;
  /** Save a change to the schedule, and move the ticked shots with it. */
  changeSchedule: (patch: Partial<Profile>) => void;
  /** The shots were replaced from outside, so none of them are ours. */
  forget: () => void;
}

const NONE: AddedPlans = new Map();

export function useEarlierShots(): UseEarlierShots {
  const { shots, replaceAll } = useShotsContext();
  const { profile, setSchedule, setScheduleAnchor } = useProfileContext();
  // The ones ticked on this visit, so unticking, or changing the schedule
  // straight afterwards, only ever touches those.
  const [added, setAdded] = useState<AddedPlans>(NONE);
  // The anchor saved along with them, so unticking can take it back.
  const [anchor, setAnchor] = useState<string | undefined>();
  const on = added.size > 0;

  const saveAnchor = (next: string | undefined) => {
    setAnchor(next);
    if (next) setScheduleAnchor(next);
  };

  const setOn = (next: boolean) => {
    if (next) {
      const plans = planEarlierShots(shots, profile);
      if (!replaceAll(withPlans(shots, plans))) return;
      setAdded(plans);
      if (!profile.scheduleAnchor) saveAnchor(earlierShotsAnchor(shots, profile));
      return;
    }
    // Planned for no schedule at all, which takes every one of them off.
    if (!replaceAll(replanAdded(shots, added, {}).shots)) return;
    setAdded(NONE);
    if (anchor && profile.scheduleAnchor === anchor) setScheduleAnchor(undefined);
    setAnchor(undefined);
  };

  const changeSchedule = (patch: Partial<Profile>) => {
    setSchedule(patch); // clears the saved anchor
    if (!on) return;
    const next: Profile = { ...profile, ...patch, scheduleAnchor: undefined };
    const again = replanAdded(shots, added, next);
    if (!replaceAll(again.shots)) return;
    setAdded(again.added);
    saveAnchor(again.added.size > 0 ? earlierShotsAnchor(shots, next) : undefined);
  };

  return {
    on,
    // Where each ticked shot has no plan right now (the last day was just
    // unpicked), the box stays: they are partway through changing the schedule.
    count: on ? added.size : planEarlierShots(shots, profile).size,
    setOn,
    changeSchedule,
    forget: () => {
      setAdded(NONE);
      setAnchor(undefined);
    },
  };
}
