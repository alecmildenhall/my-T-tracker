// src/components/OptionalFieldsSettings.tsx
//
// Settings → "Track bleeding and cramping": one switch per opt-in
// question (bleeding, cramping), each with its fixed line saying what it is.
//
// The safety model this follows is the README's, and it is not negotiable:
//   - OFF by default. Showing it unasked risks dysphoria and cannot be undone;
//     hiding it costs one switch.
//   - Neutral, fixed names: Bleeding and Cramping, never "breakthrough".
//   - Off HIDES, it never deletes. Turning one off changes no stored answer.
//
// Nothing else is said here: no paragraph, no note when a switch flips, and no
// erase (decided with Alec, 2026-12-19). The switch shows on or off itself.
//
// Both fields render from one table (utils/optionalFields), so they cannot
// drift apart one control at a time.
import React, { useId } from "react";
import { useProfileContext } from "../context/ProfileContext";
import {
  OPTIONAL_FIELDS,
  isFieldOn,
  type OptionalFieldDef,
} from "../utils/optionalFields";

const OptionalField: React.FC<{ def: OptionalFieldDef }> = ({ def }) => {
  const { profile, updateProfile } = useProfileContext();
  const on = isFieldOn(def, profile);
  const switchId = useId();
  const nameId = useId();
  const hintId = useId();

  return (
    // A label, so a tap anywhere on the row flips its switch.
    <label
      htmlFor={switchId}
      className={`opt-row${on ? " opt-row--on" : ""}`}
    >
      <span className="opt-row__text">
        <span className="opt-row__name" id={nameId}>
          {def.name}
        </span>
        <span className="opt-row__sub" id={hintId}>
          {def.hint}
        </span>
      </span>
      <button
        id={switchId}
        type="button"
        className="opt-switch"
        role="switch"
        aria-checked={on}
        aria-labelledby={nameId}
        aria-describedby={hintId}
        onClick={() => updateProfile({ [def.onKey]: !on })}
      />
    </label>
  );
};

export const OptionalFieldsSettings: React.FC = () => (
  <div className="opt-list">
    {OPTIONAL_FIELDS.map((def) => (
      <OptionalField key={def.id} def={def} />
    ))}
  </div>
);
