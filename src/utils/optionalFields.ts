// src/utils/optionalFields.ts
//
// The two opt-in questions, bleeding and cramping, described ONCE.
//
// They are deliberately symmetrical: the same switch in Settings, the same
// chip group and Clear link on the log sheet, the same
// History text and filter, the same CSV rule and the same erase. Only their
// answers differ. Every surface reads this table rather than naming either field
// itself, so the two cannot drift apart one screen at a time.

import {
  BLEEDING_AMOUNTS,
  CRAMPING_LEVELS,
  isBleedingAmount,
  isCrampingLevel,
  type ShotEntry,
} from "../types/shot";
import type { Profile } from "../types/profile";

export type OptionalFieldId = "bleeding" | "cramping";

export interface OptionalFieldDef {
  id: OptionalFieldId;
  /** Where the answer lives on a shot. */
  shotKey: "bleeding" | "cramping";
  /** Where the switch lives on the profile. */
  onKey: "bleedingOn" | "crampingOn";
  /** What the field is called everywhere. Fixed: not renamable. */
  name: string;
  /** The one-line hint under the switch. */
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
    name: "Bleeding",
    hint: "Track spotting or menstrual bleeding with your shots",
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
    name: "Cramping",
    // Not "menstrual cramping": on T it often comes with no period at all, so
    // that word would mislabel exactly the people most likely to use this.
    hint: "Track cramping with your shots, with or without a period",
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

/** How many shots carry an answer to this field, on or off. */
export function countAnswered(
  def: OptionalFieldDef,
  shots: readonly ShotEntry[],
): number {
  return shots.filter((s) => def.isAnswer(s[def.shotKey])).length;
}

/** Remove this field's answer from every shot, and nothing else. */
export function eraseAnswers(
  def: OptionalFieldDef,
  shots: readonly ShotEntry[],
): ShotEntry[] {
  return shots.map((s) => {
    if (s[def.shotKey] === undefined) return s;
    const next = { ...s };
    delete next[def.shotKey];
    return next;
  });
}

