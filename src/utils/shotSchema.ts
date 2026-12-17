// src/utils/shotSchema.ts
// Zod schemas describing the on-disk backup format. This is the single source of
// truth for validating untrusted import files: structure, types, and ranges are
// all enforced here so importData.ts can trust anything that parses.
import { z } from "zod";
import { APP_NAME, FORMAT_VERSION } from "../appMeta";
import { isRealDate, isShotDateInRange } from "./civilDate";
import { WEEKDAYS } from "./weekday";
import {
  MAX_FIELD_NAME_LENGTH,
  MIN_INTERVAL_DAYS,
  MAX_INTERVAL_DAYS,
} from "../types/profile";
import {
  BLEEDING_AMOUNTS,
  CRAMPING_LEVELS,
  OFF_DAYS_PATTERNS,
  PAIN_LEVELS,
  SORENESS_DURATIONS,
} from "../types/shot";

const TIME_RE = /^\d{2}:\d{2}$/; // HH:MM

/** True for a valid 24-hour HH:MM time (rejects 24:00, 08:99, etc.). */
function isRealTime(value: string): boolean {
  if (!TIME_RE.test(value)) return false;
  const [h, min] = value.split(":").map(Number);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

/**
 * One shot entry. `strictObject` rejects any unexpected key so a malformed or
 * hostile file can't smuggle extra data past validation. Optional fields may be
 * omitted but, if present, must be well-formed — empty strings are rejected, in
 * line with the "undefined, never ''" rule for `ShotEntry`.
 */
export const shotEntrySchema = z.strictObject({
  id: z.string().min(1),
  // The same plausible range the log form enforces, not merely a real calendar
  // date. Import is the other way into storage, so a bound applied only at the
  // form is a bound with a door beside it — a hand-edited or hand-written file
  // could still put year 9999 in front of a chart. `isShotDateInRange` is that one
  // rule; see civilDate.ts.
  //
  // An entry this rejects is SKIPPED, and the rest of the file still restores —
  // see `backupEnvelopeSchema` below and `parseBackup`. This comment used to say
  // the whole file was refused; that was true, and was the wrong answer, because
  // a backup is usually the only copy left by the time it is imported.
  date: z
    .string()
    .refine(isShotDateInRange, "date outside the supported range"),
  time: z.string().refine(isRealTime, "invalid time").optional(),
  doseMg: z.number().finite().nonnegative().optional(),
  injectionSite: z.string().min(1).optional(),
  injectionSitePosition: z.string().min(1).optional(),
  testosteroneEster: z.string().min(1).optional(),
  carrierOil: z.string().min(1).optional(),
  pain: z.enum(PAIN_LEVELS).optional(),
  offDays: z.enum(OFF_DAYS_PATTERNS).optional(),
  // How this shot's own site settled, answered at the NEXT shot. Enumerated
  // like pain and off days, so a hand-edited file cannot smuggle a value the
  // app would then render as a blank label.
  afterSoreness: z.enum(SORENESS_DURATIONS).optional(),
  afterLump: z.boolean().optional(),
  bleeding: z.enum(BLEEDING_AMOUNTS).optional(),
  cramping: z.enum(CRAMPING_LEVELS).optional(),
  notes: z.string().min(1).optional(),
  // Same range rule as `date`: a planned date is a date the app could have
  // produced, so it is bounded identically. Import is the other way into
  // storage, and a bound on the form alone is a bound with a door beside it.
  plannedFor: z
    .string()
    .refine(isShotDateInRange, "plannedFor outside the supported range")
    .optional(),
});

/**
 * Optional profile carried in a backup so a restore is a complete snapshot, not
 * just the shot list. Strict + allowlisted like a shot: unknown keys are rejected
 * so a hostile file can't smuggle data past validation, and both fields are
 * optional (an older backup with no profile, or a user who set neither, is fine).
 * `preferredName` is PII, so a backup file is inherently sensitive — the UI warns
 * that backups are unencrypted.
 */
export const profileSchema = z.strictObject({
  // A future start date is allowed on purpose: someone planning to start T later
  // is a legitimate case. The milestone engine reads a future start as "not
  // started yet" (currentMilestone returns null until the date passes), so there
  // is no negative-time bug to guard against — and rejecting it here would make a
  // profile fail to re-import the very date the app let the user set.
  // Any real calendar date, with no range — matching the field itself, which is
  // deliberately unbounded (see JourneySettings and the civilDate.ts header).
  // Importing must accept whatever the app let someone set, or a profile fails
  // to re-import the very date it stored.
  startDate: z.string().refine(isRealDate, "invalid date").optional(),
  preferredName: z.string().min(1).optional(),
  // An enum per element: only the seven weekday keys are accepted, so a
  // hand-edit or hostile file can't smuggle an arbitrary string past the
  // boundary. The DTO de-duplicates; this only rules on membership.
  shotDays: z.array(z.enum(WEEKDAYS)).optional(),
  // The rhythm the user chose. Restoring without it would send the mode back to
  // whatever the values imply, which is the collision the field exists to
  // resolve.
  scheduleMode: z.enum(["grid", "rolling", "none"]).optional(),
  firstRunDone: z.boolean().optional(),
  bleedingOn: z.boolean().optional(),
  crampingOn: z.boolean().optional(),
  // Bounded like the Settings field, so the app never exports a name its own
  // importer refuses.
  bleedingName: z.string().min(1).max(MAX_FIELD_NAME_LENGTH).optional(),
  crampingName: z.string().min(1).max(MAX_FIELD_NAME_LENGTH).optional(),
  optionalFieldsNoteDone: z.boolean().optional(),
  // Bounds imported rather than restated, so this and the DTO allowlist cannot
  // drift into the app exporting a file its own importer refuses.
  intervalDays: z
    .number()
    .int()
    .min(MIN_INTERVAL_DAYS)
    .max(MAX_INTERVAL_DAYS)
    .optional(),
  // The date the schedule grid is aligned to. Same range rule as a shot date.
  scheduleAnchor: z
    .string()
    .refine(isShotDateInRange, "scheduleAnchor outside the supported range")
    .optional(),
});

/**
 * The backup envelope. `app` and `formatVersion` are fixed literals: a file from
 * another app or a newer/older format is rejected rather than guessed at. `profile`
 * is optional and additive — files without it (older exports) still validate, so
 * adding it needs no formatVersion bump.
 */
export const backupSchema = z.strictObject({
  app: z.literal(APP_NAME),
  formatVersion: z.literal(FORMAT_VERSION),
  appVersion: z.string(),
  exportedAt: z.string(),
  shots: z.array(shotEntrySchema),
  profile: profileSchema.optional(),
});

export type Backup = z.infer<typeof backupSchema>;

/**
 * The same envelope, with the contents left unjudged.
 *
 * `backupSchema` above is all-or-nothing, which is right for *writing* a file
 * (see exportData) and wrong for reading one back: a single unreadable entry
 * would refuse the whole restore, and by the time someone imports a backup it is
 * usually the only copy left. So import validates the envelope with this, then
 * judges each entry on its own — see `parseBackup`.
 *
 * Derived from `backupSchema` rather than restated, so the envelope fields have
 * one definition: a field added to the format cannot be enforced on export and
 * silently unenforced on import.
 *
 * The envelope stays strict, and deliberately so. `app`, `formatVersion` and the
 * absence of unknown keys are about whether this is *our file at all*; getting
 * those wrong is not a bad row, it is a bad answer to "did you pick the right
 * file". That distinction is the whole rule: refuse at the file level, degrade at
 * the row level.
 */
export const backupEnvelopeSchema = backupSchema.extend({
  shots: z.array(z.unknown()),
  profile: z.unknown().optional(),
});
