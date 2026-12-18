// src/components/OptionalFieldsSettings.tsx
//
// Settings → "Optional logging fields": the switches for the opt-in questions
// (bleeding, cramping), what each is called, and erasing their answers.
//
// The safety model this follows is the README's, and it is not negotiable:
//   - OFF by default. Showing it unasked risks dysphoria and cannot be undone;
//     hiding it costs one switch.
//   - The user names it. Presets plus their own word; never "breakthrough".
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
  fieldName,
  isFieldOn,
  normalizeFieldName,
  type OptionalFieldDef,
  type OptionalFieldId,
} from "../utils/optionalFields";
import { MAX_FIELD_NAME_LENGTH } from "../types/profile";

const CUSTOM = "custom";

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
  const name = fieldName(def, profile);
  const stored = normalizeFieldName(profile[def.nameKey]);
  const answered = countAnswered(def, shots);
  const nameId = useId();
  const hintId = useId();

  // Which name chip is selected. Derived from the stored name, except that
  // "Something else" has to stay selected while its box is still empty, which
  // the stored name alone cannot say (blank means "the default").
  const storedIsPreset =
    stored === undefined ||
    def.presets.some((p) => p.toLowerCase() === stored.toLowerCase());
  const [customPicked, setCustomPicked] = useState(!storedIsPreset);
  const choice = customPicked
    ? CUSTOM
    : (def.presets.find(
        (p) => p.toLowerCase() === (stored ?? def.defaultName).toLowerCase(),
      ) ?? def.defaultName);
  const [customText, setCustomText] = useState(storedIsPreset ? "" : (stored ?? ""));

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

  const pickName = (value: string) => {
    if (value === CUSTOM) {
      setCustomPicked(true);
      updateProfile({ [def.nameKey]: normalizeFieldName(customText) });
      return;
    }
    setCustomPicked(false);
    // The default is stored as nothing, so a later change of default reaches
    // everyone who never chose.
    updateProfile({
      [def.nameKey]: value === def.defaultName ? undefined : value,
    });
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

      {on && (
        <div className="opt-detail">
          <fieldset className="pain-field">
            <legend>What should it be called?</legend>
            <p className="field-hint opt-detail__hint">
              Used on the log sheet, in History and in your CSV.
            </p>
            <div className="pain-chips">
              {[...def.presets, CUSTOM].map((value) => (
                <label
                  key={value}
                  className={`pain-chip pain-chip--neutral${
                    choice === value ? " pain-chip--on" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name={`${def.id}-name`}
                    value={value}
                    checked={choice === value}
                    onChange={() => pickName(value)}
                  />
                  {value === CUSTOM ? "Something else" : value}
                </label>
              ))}
            </div>
          </fieldset>
          {choice === CUSTOM && (
            <label className="form-column">
              Your word for it
              <input
                type="text"
                value={customText}
                maxLength={MAX_FIELD_NAME_LENGTH}
                placeholder={def.namePlaceholder}
                autoComplete="off"
                onChange={(e) => {
                  setCustomText(e.target.value);
                  updateProfile({
                    [def.nameKey]: normalizeFieldName(e.target.value),
                  });
                }}
              />
            </label>
          )}
        </div>
      )}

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
