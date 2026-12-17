// src/components/OptionalFieldsNote.tsx
//
// A one-time pointer on Home to the opt-in fields in Settings.
//
// Deliberately NEUTRAL: it does not name bleeding or cramping. Home is the
// screen most often seen over a shoulder, and the person who would be hurt by
// seeing the subject unasked is exactly who the off-by-default rule protects.
// It only says that optional fields exist, so the people who want them can
// find them without the subject being put in front of anyone.
//
// Shown once there are a few shots (a brand-new user has the first-run card
// and enough to read), never while either field is on, and gone for good after
// either button.
import React from "react";

interface Props {
  onShow: () => void;
  onDismiss: () => void;
}

export const OptionalFieldsNote: React.FC<Props> = ({ onShow, onDismiss }) => (
  <section className="nudge" aria-label="Optional logging fields">
    <p>
      You can add optional fields to the log sheet.{" "}
      <span>They stay off unless you turn them on.</span>
    </p>
    <div className="nudge__actions">
      <button type="button" className="secondary-button" onClick={onShow}>
        See what’s there
      </button>
      <button type="button" className="link-button" onClick={onDismiss}>
        Not for me
      </button>
    </div>
  </section>
);
