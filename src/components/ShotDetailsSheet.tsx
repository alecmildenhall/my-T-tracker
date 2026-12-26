// src/components/ShotDetailsSheet.tsx
// "See this shot": a read-only look at one entry, opened from a chart.
//
// It uses the log form's own labels so a field reads the same here as where it
// was answered, and shows a blank as "Not answered" with an Add beside it. Add
// and "Edit this shot" both open the REAL log sheet — one editor, not a second
// smaller one that would drift from it — landing on the field that was tapped.
import React, { useEffect, useRef, useState } from "react";
import { isSiteBleed, type ShotEntry } from "../types/shot";
import { CloseButton } from "./CloseButton";
import { Modal, SHEET_EXIT_MS } from "./Modal";
import { useBarRoom } from "../hooks/useBarRoom";
import { formatDateForDisplay, formatTimeForDisplay } from "../utils/datetime";
import { daysFromPlanned, previousShotBefore } from "../utils/schedule";
import { compareShotsChrono } from "../utils/sortShots";
import { painLabel } from "../utils/painLabel";
import { SITE_BLEED_NAME, siteBleedLabel } from "../utils/siteBleedLabel";
import { offDaysLabel } from "../utils/offDaysLabel";
import { offDaysWindowDays } from "../utils/offDaysWindow";
import {
  settledQuestions,
  sorenessShortLabel,
  storedLump,
  storedSoreness,
} from "../utils/soreness";
import { timingPhrase } from "../utils/trends";
import type { Profile } from "../types/profile";
import {
  answerLabel,
  fieldsOn,
  type OptionalFieldId,
} from "../utils/optionalFields";

/** The fields "Add" can land on in the log sheet. */
export type ShotField =
  | "dose"
  | "site"
  | "pain"
  | "siteBleed"
  | "offDays"
  | "soreness"
  | "lump"
  | OptionalFieldId;

const HEADING_ID = "shot-details-title";

const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

interface Row {
  label: string;
  value: string | null;
  /** Where Add goes. Absent: the row is shown only when it has a value. */
  field?: ShotField;
  /** Which shot's sheet Add opens, when it is not this one. */
  target?: ShotEntry;
}

interface ShotDetailsSheetProps {
  shot: ShotEntry;
  shots: ShotEntry[];
  today: string;
  /** Which opt-in fields are on. A field that
   *  is off gets no row, even with an answer stored: off hides everywhere. */
  profile?: Partial<Profile>;
  onClose: () => void;
  /** `target` is the shot whose log sheet asks the question, when that is
   *  not this one: how a shot was sore is asked from the NEXT shot's sheet. */
  onEdit: (field?: ShotField, target?: ShotEntry) => void;
  /** The control that opened this sheet. Named rather than inferred from
   *  what had focus: Safari does not focus a button on tap, so "whatever was
   *  focused" is <body> on the platform this is built for. */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  /** Where focus goes if that control is gone by the time this closes. */
  fallbackFocusRef?: React.RefObject<HTMLElement | null>;
}

export const ShotDetailsSheet: React.FC<ShotDetailsSheetProps> = ({
  shot,
  shots,
  today,
  profile,
  onClose,
  onEdit,
  returnFocusRef,
  fallbackFocusRef,
}) => {
  const sheetRef = useBarRoom<HTMLDivElement>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const close = () => {
    if (closing) return;
    setClosing(true);
    timer.current = setTimeout(onClose, SHEET_EXIT_MS);
  };

  const delta = daysFromPlanned(shot);
  const site = [shot.injectionSitePosition, shot.injectionSite]
    .filter(Boolean)
    .join(" ");
  const elapsed = daysBetween(shot.date, today);
  const settled = settledQuestions(
    Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null,
    storedSoreness(shot),
    storedLump(shot),
  );
  // How this shot was sore is asked on the NEXT shot's sheet, the one whose
  // "previous shot" this is, and stored here. So that is where Add goes. The
  // latest shot has no such sheet yet: it is asked when the next one is
  // logged, so it offers no Add. A same-day next shot asks nothing (a split
  // dose), so it does not count.
  const asker = shots
    .filter(
      (s) =>
        s.id !== shot.id &&
        s.date !== shot.date &&
        previousShotBefore(s.date, shots, s.id)?.id === shot.id,
    )
    .sort(compareShotsChrono)[0];
  // A same-day previous shot leaves no days to ask about, and the log sheet
  // does not ask — so an Add would land on a question that is not there.
  const offDaysAsked = offDaysWindowDays(shots, shot.date, shot.id) !== 0;

  const rows: Row[] = [
    { label: "Time", value: shot.time ? formatTimeForDisplay(shot.time) : null },
    {
      label: "Dose",
      value: typeof shot.doseMg === "number" ? `${shot.doseMg} mg` : null,
      field: "dose",
    },
    {
      label: "Timing",
      value:
        typeof delta === "number"
          ? timingPhrase(delta).replace(/^taken/, "Taken")
          : null,
    },
    { label: "Injection site", value: site || null, field: "site" },
    { label: "Type of T", value: shot.testosteroneEster ?? null },
    { label: "Carrier oil", value: shot.carrierOil ?? null },
    {
      label: "Injection pain at the shot site",
      value: shot.pain ? painLabel(shot.pain) : null,
      field: "pain",
    },
    {
      label: SITE_BLEED_NAME,
      value: isSiteBleed(shot.siteBleed) ? siteBleedLabel(shot.siteBleed) : null,
      field: "siteBleed",
    },
    {
      label: "Any days your mood or energy felt off?",
      value: shot.offDays ? offDaysLabel(shot.offDays) : null,
      field: offDaysAsked ? "offDays" : undefined,
    },
    {
      label: "How long was it sore?",
      value: shot.afterSoreness ? sorenessShortLabel(shot.afterSoreness) : null,
      field: asker && settled.durations.length > 0 ? "soreness" : undefined,
      target: asker,
    },
    {
      label: "Any lump that hasn’t absorbed?",
      value:
        typeof shot.afterLump === "boolean"
          ? shot.afterLump
            ? "Yes"
            : "No"
          : null,
      field: asker && settled.lump ? "lump" : undefined,
      target: asker,
    },
    // The opt-in fields sit beside off days on the log sheet and ask about the
    // same days, so they share its rule for when there is anything to ask.
    ...fieldsOn(profile).map(
      (def): Row => ({
        label: def.name,
        value: answerLabel(def, shot[def.shotKey]) ?? null,
        field: offDaysAsked ? def.id : undefined,
      }),
    ),
    { label: "Notes", value: shot.notes ?? null },
  ];

  const dateLabel = formatDateForDisplay(shot.date, today);

  return (
    <Modal
      labelledBy={HEADING_ID}
      onClose={close}
      variant="sheet"
      closing={closing}
      initialFocusRef={headingRef}
      restoreFocusRef={returnFocusRef}
      fallbackFocusRef={fallbackFocusRef}
    >
      <div className="shot-details" ref={sheetRef}>
        <div className="shot-form__bar shot-form__bar--top">
          <CloseButton onClick={close} />
          <h2
            id={HEADING_ID}
            className="shot-form__title"
            ref={headingRef}
            tabIndex={-1}
          >
            Shot on {dateLabel}
          </h2>
        </div>
        <dl className="shot-details__list">
          {rows
            .filter((r) => r.value !== null || r.field)
            .map((r) => (
              <div key={r.label} className="shot-details__row">
                <dt>{r.label}</dt>
                <dd>
                  {r.value !== null ? (
                    r.value
                  ) : (
                    <>
                      <span className="shot-details__blank">Not answered</span>{" "}
                      <button
                        type="button"
                        className="link-button shot-details__add"
                        aria-label={`Add ${r.label
                          .replace(/\?$/, "")
                          .toLowerCase()}`}
                        onClick={() => onEdit(r.field, r.target)}
                      >
                        Add
                      </button>
                    </>
                  )}
                </dd>
              </div>
            ))}
        </dl>
        <div className="shot-form__bar shot-form__bar--bottom">
          <button
            type="button"
            className="primary-button shot-details__edit"
            onClick={() => onEdit()}
          >
            Edit this shot
          </button>
        </div>
      </div>
    </Modal>
  );
};
