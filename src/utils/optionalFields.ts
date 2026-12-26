// src/utils/optionalFields.ts
//
// The two opt-in questions, bleeding and cramping, described ONCE.
//
// They are deliberately symmetrical: the same switch in Settings, the same
// chip group and Clear link on the log sheet, the same
// History text and filter, and the same CSV rule. Only their
// answers differ. Every surface reads this table rather than naming either field
// itself, so the two cannot drift apart one screen at a time.

import {
  BLEEDING_AMOUNTS,
  CRAMPING_LEVELS,
  isBleedingAmount,
  isCrampingLevel,
} from "../types/shot";
import type { Profile } from "../types/profile";

export type OptionalFieldId = "bleeding" | "cramping";

export interface OptionalFieldDef {
  id: OptionalFieldId;
  /** Where the answer lives on a shot. */
  shotKey: "bleeding" | "cramping";
  /** Where the switch lives on the profile. */
  onKey: "bleedingOn" | "crampingOn";
  /** The question's name on the log sheet, See this shot and the History
   *  filter. Says which kind it means, because nothing around it does
   *  (Alec, 2026-12-25). Fixed: not renamable. */
  name: string;
  /** The switch in Settings, which has `hint` under it to say which kind. */
  switchName: string;
  /** What Trends calls it. The shot site chart there counts bleeding too, so
   *  this one says which bleeding it means (Alec, 2026-12-25). */
  chartName: string;
  /** The same for one shot's amount: "light menstrual bleeding". */
  chartNoun: string;
  /** Which kind it means, under the switch's name. Kept short enough for one
   *  line on an iPhone; the heading above already says "Track". */
  hint: string;
  /** The answers, in order, with their on-screen labels. */
  answers: readonly { value: string; label: string }[];
  isAnswer: (value: unknown) => boolean;
}

const BLEEDING_LABELS: Record<(typeof BLEEDING_AMOUNTS)[number], string> = {
  none: "None",
  spotting: "Spotting",
  light: "Light",
  heavy: "Heavy",
};

const CRAMPING_LABELS: Record<(typeof CRAMPING_LEVELS)[number], string> = {
  none: "None",
  mild: "Mild",
  moderate: "Moderate",
  severe: "Severe",
};

export const OPTIONAL_FIELDS: readonly OptionalFieldDef[] = [
  {
    id: "bleeding",
    shotKey: "bleeding",
    onKey: "bleedingOn",
    name: "Menstrual bleeding",
    switchName: "Bleeding",
    chartName: "Spotting or menstrual bleeding",
    chartNoun: "menstrual bleeding",
    hint: "Spotting or menstrual bleeding",
    answers: BLEEDING_AMOUNTS.map((value) => ({
      value,
      label: BLEEDING_LABELS[value],
    })),
    isAnswer: isBleedingAmount,
  },
  {
    id: "cramping",
    shotKey: "cramping",
    onKey: "crampingOn",
    name: "Pelvic cramping",
    switchName: "Cramping",
    chartName: "Cramping",
    chartNoun: "cramping",
    // Not "menstrual cramping": on T it often comes with no period at all, so
    // that word would mislabel exactly the people most likely to use this.
    // "Pelvic" (Alec, 2026-12-20) says WHERE without saying why: it is the
    // term clinicians and trans care research use for this on testosterone,
    // and it rules out a stomach ache or a leg cramp.
    hint: "Pelvic cramping",
    answers: CRAMPING_LEVELS.map((value) => ({
      value,
      label: CRAMPING_LABELS[value],
    })),
    isAnswer: isCrampingLevel,
  },
];

export function optionalField(id: OptionalFieldId): OptionalFieldDef {
  const def = OPTIONAL_FIELDS.find((f) => f.id === id);
  if (!def) throw new Error(`unknown optional field: ${id}`);
  return def;
}

/** Whether the user has switched this question on. */
export function isFieldOn(
  def: OptionalFieldDef,
  profile: Partial<Profile> | undefined,
): boolean {
  return profile?.[def.onKey] === true;
}

/** The label for a stored answer, or undefined for one this build cannot read. */
export function answerLabel(
  def: OptionalFieldDef,
  value: unknown,
): string | undefined {
  return def.answers.find((a) => a.value === value)?.label;
}

/** The fields switched on, in their fixed order. */
export function fieldsOn(
  profile: Partial<Profile> | undefined,
): OptionalFieldDef[] {
  return OPTIONAL_FIELDS.filter((def) => isFieldOn(def, profile));
}
