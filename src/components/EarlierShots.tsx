// src/components/EarlierShots.tsx
//
// Under the schedule question, for someone who set a schedule after logging
// shots: use it for those shots too? Off until they say so, because an old shot
// would look late if the schedule was different back then.
import React from "react";
import type { UseEarlierShots } from "../hooks/useEarlierShots";

export const EarlierShots: React.FC<{
  idPrefix: string;
  earlier: UseEarlierShots;
}> = ({ idPrefix, earlier: { on, count: n, setOn } }) => {
  if (n === 0) return null;
  return (
    <label className="earlier" htmlFor={`${idPrefix}-earlier`}>
      <input
        id={`${idPrefix}-earlier`}
        type="checkbox"
        aria-describedby={`${idPrefix}-earlier-why`}
        checked={on}
        onChange={(e) => setOn(e.target.checked)}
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
