// src/components/EarlierShots.tsx
//
// Under the schedule question, for someone who set a schedule after logging
// shots: use it for those shots too? Off until they say so, because an old shot
// would look late if the schedule was different back then.
import React, { useEffect, useRef, useState } from "react";
import { useProfileContext } from "../context/ProfileContext";
import { useShotsContext } from "../context/ShotsContext";
import {
  planEarlierShots,
  withoutPlans,
  withPlans,
} from "../utils/earlierShots";

export const EarlierShots: React.FC<{ idPrefix: string }> = ({ idPrefix }) => {
  const { shots, replaceAll } = useShotsContext();
  const { profile } = useProfileContext();
  // The ones ticked on this visit, so unticking, or changing the schedule
  // straight afterwards, only ever touches those.
  const [mine, setMine] = useState<string[]>([]);
  const on = mine.length > 0;
  const plans = planEarlierShots(shots, profile);

  // Trying a different day after ticking moves the shots along with it.
  const schedule = JSON.stringify([
    profile.scheduleMode,
    profile.shotDays,
    profile.intervalDays,
  ]);
  const planned = useRef(schedule);
  useEffect(() => {
    if (planned.current === schedule) return;
    planned.current = schedule;
    if (!on) return;
    const blank = withoutPlans(shots, mine);
    const again = planEarlierShots(blank, profile);
    for (const id of again.keys()) if (!mine.includes(id)) again.delete(id);
    replaceAll(withPlans(blank, again));
  }, [schedule, on, mine, shots, profile, replaceAll]);

  // Where each ticked shot has no plan right now (the last day was just
  // unpicked), the box stays: they are partway through changing the schedule.
  if (!on && plans.size === 0) return null;
  const n = on ? mine.length : plans.size;
  return (
    <label className="earlier" htmlFor={`${idPrefix}-earlier`}>
      <input
        id={`${idPrefix}-earlier`}
        type="checkbox"
        aria-describedby={`${idPrefix}-earlier-why`}
        checked={on}
        onChange={(e) => {
          if (e.target.checked) {
            replaceAll(withPlans(shots, plans));
            setMine([...plans.keys()]);
          } else {
            replaceAll(withoutPlans(shots, mine));
            setMine([]);
          }
        }}
      />
      <span>
        {n === 1
          ? "Use this for my earlier shot too"
          : `Use this for my ${n} earlier shots too`}
        <span className="earlier__why" id={`${idPrefix}-earlier-why`}>
          Trends can then show if {n === 1 ? "it was" : "they were"} early or
          late. Leave this off if your schedule was different then.
        </span>
      </span>
    </label>
  );
};
