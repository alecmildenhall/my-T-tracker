// src/utils/offDaysWindow.ts
import { daysBetweenCivil } from "./milestones";
import { isShotDateInRange } from "./civilDate";
import { previousShotDateBefore } from "./schedule";
import { formatDateForDisplay } from "./datetime";

/**
 * How many days the "any days you felt off?" question is asking about — the gap
 * back to the previous shot — or `null` when there is no previous shot to
 * measure from.
 *
 * The question needs its recall window NAMED rather than assumed, which is
 * standard for any symptom instrument. "This week" would be plain wrong here:
 * cadence in this app runs from 3 to 14 days, so a fixed word is wrong for most
 * people. Naming the real span is also what lets the four answers keep one
 * meaning each at any interval length — the chips never change, the span does.
 *
 * `null` for the first shot is not a failure. The question still gets asked,
 * because someone logging their first shot here may have been injecting for
 * years and knows their own last one; the app simply cannot name the window, so
 * it says nothing rather than guessing. Same for a date the form cannot parse
 * yet, which is every date halfway through being typed.
 *
 * `null` means UNKNOWN and nothing else. A same-day repeat returns `0`, not
 * `null` -- it used to return `null` on the reasoning that a zero-length window
 * has no days in it to have felt off, which is true about the question and
 * wrong about this value. It made `null` carry two meanings, "there is no
 * predecessor" and "the gap is zero", and they render identically -- so the one
 * case where the app knows the span EXACTLY was displayed the same as the case
 * where it has no idea. Zero is a number the app knows; the rule about optional
 * numbers here has always been that `0` is an answer, not an absence.
 *
 * `excludeId` keeps a shot being EDITED from being its own predecessor.
 *
 * WHY THIS NEVER HAD THE BUG ITS SIBLING DID — recorded here rather than beside
 * that fix, because the hazard is someone aligning THIS function with the shape
 * of the broken one.
 *
 * This measures the interval BEFORE the shot in the form: previous shot to this
 * one. That is the same question whether you are logging or editing, so there
 * has never been a mode here to get wrong. The settled block measures the
 * interval AFTER its subject, and its subject changes with mode — the previous
 * shot when logging, the shot itself when editing — which is precisely where it
 * broke: editing measured to TODAY, so what the form could ask depended on when
 * the form was opened, and a window fixed at ten days offered all four answers
 * when recent and nothing at all when old.
 *
 * The rule that falls out, and the reason this comment exists: a span measured
 * between two STORED dates cannot move, while one measured against today is
 * stable only until tomorrow. Keep this function on stored dates.
 */
export function offDaysWindowDays(
  shots: { id: string; date: string }[],
  date: string,
  excludeId?: string,
): number | null {
  if (!isShotDateInRange(date)) return null;
  // `previousShotDateBefore` rather than another scan of the same list. It
  // already owns "which shot came before this one", including the rule that a
  // shot cannot be its own predecessor, and it deliberately counts a SAME-DAY
  // shot as the one before — right for the schedule, where two entries on one
  // day are a plausible mis-log. This function only has to decide whether that
  // gap is a window worth naming, which the `> 0` below does.
  const previous = previousShotDateBefore(date, shots, excludeId);
  if (previous === undefined || !isShotDateInRange(previous)) return null;
  const days = daysBetweenCivil(previous, date);
  // Only a NEGATIVE gap is unknowable -- it would mean the predecessor helper
  // handed back a later shot, so nothing here can be trusted to name a span.
  // Zero is a real, knowable answer and passes straight through.
  return days >= 0 ? days : null;
}

/**
 * The one date line under "Since your previous shot" on the log sheet. Every
 * question in that section is about the same days, so the dates are said once.
 *
 * With a previous shot it names both shots by date: "From your previous shot,
 * on Dec 11, until this one, on Dec 18". Relative to the shot being logged,
 * never to now, so a backdated entry still reads true. While this shot's date
 * is half-typed it stops at "until this one" rather than naming a wrong date.
 *
 * With none (a first entry) it says there is no earlier shot. The questions are
 * still asked, because someone logging their first shot here may have been
 * injecting for years.
 *
 * "Previous", never "last": on an entry from months ago "your last shot" names
 * the most recent one, not the one measured.
 */
export function sinceWindowLine(
  previousDate: string | null,
  thisDate: string,
): string {
  if (previousDate === null) {
    return "No earlier shot logged, so this covers the days before this one.";
  }
  const from = `From your previous shot, on ${formatDateForDisplay(previousDate)}, until this one`;
  return isShotDateInRange(thisDate)
    ? `${from}, on ${formatDateForDisplay(thisDate)}`
    : from;
}
