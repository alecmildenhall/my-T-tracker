// src/components/OptionalFieldsSettings.tsx
//
// Settings → "Optional logging fields": the switches for the opt-in questions
// (bleeding, cramping), and erasing their answers.
//
// The safety model this follows is the README's, and it is not negotiable:
//   - OFF by default. Showing it unasked risks dysphoria and cannot be undone;
//     hiding it costs one switch.
//   - Neutral, fixed names: Bleeding and Cramping, never "breakthrough".
//   - Off HIDES, it never deletes. No confirm is needed to turn one off because
//     nothing is lost. Erasing is a separate, confirmed act.
//
// Both fields render from one table (utils/optionalFields), so they cannot
// drift apart one control at a time.
import React, { useId, useRef, useState } from "react";
import { useShotsContext } from "../context/ShotsContext";
import { useProfileContext } from "../context/ProfileContext";
import { Modal } from "./Modal";
import {
  OPTIONAL_FIELDS,
  countAnswered,
  eraseAnswers,
  isFieldOn,
  type OptionalFieldDef,
  type OptionalFieldId,
} from "../utils/optionalFields";

function shotsWord(n: number): string {
  return n === 1 ? "1 shot" : `${n} shots`;
}

interface FieldProps {
  def: OptionalFieldDef;
  /** Called once a field's answers are erased, so answers still waiting in an
   *  unsaved log-sheet draft go too: saving that draft later would put back
   *  exactly what the user just confirmed erasing. */
  onErased?: (id: OptionalFieldId) => void;
}

const OptionalField: React.FC<FieldProps> = ({ def, onErased }) => {
  const { shots, replaceAll } = useShotsContext();
  const { profile, updateProfile } = useProfileContext();
  const on = isFieldOn(def, profile);
  const name = def.name;
  const answered = countAnswered(def, shots);
  const nameId = useId();
  const hintId = useId();

  // Said once, right after switching off, so the person knows their answers
  // are still here. Not a standing line: once read it would be clutter.
  const [justTurnedOff, setJustTurnedOff] = useState(false);

  const [confirming, setConfirming] = useState(false);
  const [eraseFailed, setEraseFailed] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const switchRef = useRef<HTMLButtonElement>(null);

  const toggle = () => {
    updateProfile({ [def.onKey]: !on });
    setJustTurnedOff(on);
  };

  const closeConfirm = () => {
    setEraseFailed(false);
    setConfirming(false);
  };

  const erase = () => {
    if (!replaceAll(eraseAnswers(def, shots))) {
      setEraseFailed(true);
      return;
    }
    onErased?.(def.id);
    setJustTurnedOff(false);
    closeConfirm();
  };

  const lower = name.toLowerCase();

  return (
    <>
      <div className={`opt-row${on ? " opt-row--on" : ""}`}>
        <div className="opt-row__text">
          <span className="opt-row__name" id={nameId}>
            {name}
          </span>
          <span className="opt-row__sub" id={hintId}>
            {def.hint}
          </span>
        </div>
        <button
          ref={switchRef}
          type="button"
          className="opt-switch"
          role="switch"
          aria-checked={on}
          aria-labelledby={nameId}
          aria-describedby={hintId}
          onClick={toggle}
        />
      </div>

      {!on && justTurnedOff && answered > 0 && (
        <p className="opt-note" role="status">
          Hidden from the log sheet, History and your CSV. Answers from{" "}
          {shotsWord(answered)} are still on this device and come back if you
          turn this on again.
        </p>
      )}

      {answered > 0 && (
        <button
          type="button"
          className="link-button opt-erase"
          onClick={() => setConfirming(true)}
        >
          Erase {lower} answers…
        </button>
      )}

      {confirming && (
        <Modal
          labelledBy={`erase-${def.id}-title`}
          onClose={closeConfirm}
          initialFocusRef={keepRef}
          // The erase link removes itself once nothing is left to erase, so
          // focus goes back to this field's own switch, which is always there.
          fallbackFocusRef={switchRef}
        >
          <h3 id={`erase-${def.id}-title`}>Erase {lower} answers?</h3>
          {eraseFailed && (
            <p className="dialog-error" role="alert">
              Couldn’t erase them. This device isn’t accepting changes right
              now, and nothing has been altered.
            </p>
          )}
          <p className="dialog-text">
            This removes the {lower} answer from <b>{shotsWord(answered)}</b>{" "}
            on this device. Everything else on those shots stays. There is no
            undo.
          </p>
          <div className="dialog-actions">
            <button
              ref={keepRef}
              type="button"
              className="secondary-button"
              onClick={closeConfirm}
            >
              Keep them
            </button>
            <button type="button" className="dialog-danger" onClick={erase}>
              Erase
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

export const OptionalFieldsSettings: React.FC<{
  onErased?: (id: OptionalFieldId) => void;
}> = ({ onErased }) => (
  <div className="opt-list">
    {OPTIONAL_FIELDS.map((def) => (
      <OptionalField key={def.id} def={def} onErased={onErased} />
    ))}
  </div>
);
