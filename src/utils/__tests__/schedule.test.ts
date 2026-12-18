import { describe, it, expect } from "vitest";
import {
  addDaysCivil,
  scheduleMode,
  plannedDateRolling,
  previousShotDateBefore,
  previousShotBefore,
  nextShotAfter,
  snapToWeekday,
  establishAnchor,
  plannedDateFor,
  planShot,
  daysFromPlanned,
  anchorReferenceDate,
} from "../schedule";
import { WEEKDAYS, weekdayOf } from "../weekday";
import { shotDateRange, isShotDateInRange } from "../civilDate";
// The point of the same-date-tie tests below is that these two agree, so the
// guard has to call BOTH rather than restate what History does.
import { sortShots } from "../shotQuery";
import type { ShotEntry } from "../../types/shot";

/** 5 Aug 2026 is a Wednesday — the anchor day for every scenario below. */
const WED = "2026-08-05";
const day = (n: number) => addDaysCivil(WED, n);

/**
 * Run a user's whole history through the grid and describe each shot the way
 * the UI would. These are the six patterns the design was chosen by: three
 * earlier designs passed some of them and failed others, and the failures are
 * what the fixed grid exists to prevent.
 */
function history(
  actuals: string[],
  shotDay = "wednesday" as const,
  interval = 7,
) {
  // The anchor is established ONCE from the first shot and frozen, exactly as
  // the profile now stores it — not recomputed from whatever is earliest.
  const anchor = establishAnchor(actuals[0], [shotDay], interval)!;
  return actuals.map((actual) => {
    const planned = plannedDateFor(actual, anchor, interval, [shotDay])!;
    const delta = daysFromPlanned({ date: actual, plannedFor: planned })!;
    return delta === 0
      ? "on time"
      : delta > 0
        ? `${delta} after`
        : `${-delta} before`;
  });
}

describe("addDaysCivil", () => {
  it("moves whole days without tripping over month or year ends", () => {
    expect(addDaysCivil("2026-08-05", 7)).toBe("2026-08-12");
    expect(addDaysCivil("2026-08-30", 7)).toBe("2026-09-06");
    expect(addDaysCivil("2026-12-29", 7)).toBe("2027-01-05");
    expect(addDaysCivil("2026-08-05", -7)).toBe("2026-07-29");
  });

  it("crosses a DST boundary without gaining or losing a day", () => {
    // The UTC-midnight technique, same as daysBetweenCivil. A local-time
    // implementation drifts by an hour here and can land on the wrong date.
    expect(addDaysCivil("2026-03-28", 1)).toBe("2026-03-29"); // EU spring forward
    expect(addDaysCivil("2026-10-24", 1)).toBe("2026-10-25"); // EU fall back
    expect(addDaysCivil("2026-03-07", 1)).toBe("2026-03-08"); // US spring forward
  });

  it("handles a leap day", () => {
    expect(addDaysCivil("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysCivil("2028-02-29", 1)).toBe("2028-03-01");
  });

  it("returns the input unchanged when it cannot parse", () => {
    expect(addDaysCivil("not-a-date", 7)).toBe("not-a-date");
  });

  it("pads a three-digit year, so the result is always YYYY-MM-DD", () => {
    // Unpadded this returned "999-01-08", which fails CIVIL_DATE_RE everywhere
    // downstream. civilDateParts accepts years 100–999, so it is reachable.
    expect(addDaysCivil("0999-01-01", 7)).toBe("0999-01-08");
  });

  it("returns the input rather than a date its own parser would reject", () => {
    // An earlier version of the test above pinned "0099-12-31" as the expected
    // output, which is junk: civilDateParts rejects years under 100, so that
    // string would have flowed on as if it were a date. Padding fixed the
    // middle of the range and not the ends — a year past 9999 gives five
    // digits, a negative gives "00-1". Rather than enumerate the ways the
    // output can be unusable, it is parsed back and refused if it does not
    // survive.
    expect(addDaysCivil("0100-01-01", -1)).toBe("0100-01-01");
    expect(addDaysCivil("9999-12-01", 400)).toBe("9999-12-01");
  });

  it("refuses a non-finite day count rather than emitting NaN-NaN-NaN", () => {
    expect(addDaysCivil("2026-08-05", NaN)).toBe("2026-08-05");
    expect(addDaysCivil("2026-08-05", Infinity)).toBe("2026-08-05");
  });
});

describe("establishAnchor", () => {
  it("snaps the first shot to the nearest shot day", () => {
    // A first shot taken one day early still anchors the grid to Wednesday —
    // which is the entire reason shot day is required.
    expect(establishAnchor(day(-1), ["wednesday"], 7)).toBe(WED);
    expect(establishAnchor(day(1), ["wednesday"], 7)).toBe(WED);
    expect(establishAnchor(WED, ["wednesday"], 7)).toBe(WED);
  });

  it("picks the nearer occurrence when a shot sits between two", () => {
    // Sunday is 4 days after one Wednesday and 3 before the next.
    expect(establishAnchor(day(4), ["wednesday"], 7)).toBe(day(7));
  });

  it("is null for a date it cannot read", () => {
    expect(establishAnchor("nope", ["wednesday"], 7)).toBeNull();
  });
});

describe("establishAnchor — cadences a weekday cannot describe", () => {
  it("refuses to anchor anything that is not a whole number of weeks", () => {
    // Snapping only aligns the grid when the interval is a multiple of 7. On a
    // 10-day cadence the grid walks across the week, so the snap injects a
    // fixed offset every shot then carries, frozen. Measured before the guard:
    // a user injecting EXACTLY every 10 days read "3 days before" on all of
    // them, forever — the failure this module's header rejects.
    for (const interval of [1, 3, 10, 13, 30]) {
      expect(establishAnchor("2026-08-09", ["wednesday"], interval)).toBeNull();
    }
  });

  it("anchors every whole number of weeks", () => {
    for (const interval of [7, 14, 21, 28]) {
      expect(establishAnchor(day(-1), ["wednesday"], interval)).toBe(WED);
    }
  });

  it("refuses an out-of-range interval outright", () => {
    expect(establishAnchor(WED, ["wednesday"], 0)).toBeNull();
    expect(establishAnchor(WED, ["wednesday"], 7.5)).toBeNull();
    expect(establishAnchor(WED, ["wednesday"], 371)).toBeNull(); // > 365
  });
});

describe("establishAnchor — refusing to mint what the boundaries drop", () => {
  it("returns null rather than an anchor outside the storable range", () => {
    // Snapping moves up to 3 days either way, so it can step past the range
    // every persistence boundary enforces. Each of them would have dropped it
    // silently, leaving the user with no planned dates and nothing explaining
    // why — so the producer refuses instead.
    expect(establishAnchor("1900-01-01", ["sunday"], 7)).toBeNull();
  });
});

describe("snapToWeekday", () => {
  it("reaches every weekday from any day, within half a week", () => {
    for (const target of WEEKDAYS) {
      for (let offset = 0; offset < 7; offset++) {
        const snapped = snapToWeekday(day(offset), target)!;
        expect(weekdayOf(snapped)).toBe(target);
        expect(
          Math.abs(
            daysFromPlanned({ date: day(offset), plannedFor: snapped })!,
          ),
        ).toBeLessThanOrEqual(3);
      }
    }
  });
});

describe("plannedDateFor", () => {
  it("claims the nearest slot", () => {
    expect(plannedDateFor(WED, WED, 7, ["wednesday"])).toBe(WED);
    expect(plannedDateFor(day(8), WED, 7, ["wednesday"])).toBe(day(7));
    expect(plannedDateFor(day(13), WED, 7, ["wednesday"])).toBe(day(14));
  });

  it("gives an exact midpoint to the LATER slot, on both sides of the anchor", () => {
    // A behaviour, not an implementation: this cannot distinguish
    // `floor(x + 0.5)` from `Math.round`, because in JavaScript they are the
    // same function. It pins which way a tie falls, which is the part a future
    // edit could change without noticing.
    const interval = 8; // even, so half of it is a whole number of days
    expect(plannedDateFor(day(4), WED, interval, ["wednesday"])).toBe(day(8));
    expect(plannedDateFor(day(-4), WED, interval, ["wednesday"])).toBe(WED);
  });

  it("works for a shot before the anchor", () => {
    expect(plannedDateFor(day(-7), WED, 7, ["wednesday"])).toBe(day(-7));
    expect(plannedDateFor(day(-6), WED, 7, ["wednesday"])).toBe(day(-7));
  });

  it("works for a fortnightly grid", () => {
    expect(plannedDateFor(day(14), WED, 14, ["wednesday"])).toBe(day(14));
    expect(plannedDateFor(day(15), WED, 14, ["wednesday"])).toBe(day(14));
    expect(plannedDateFor(day(7), WED, 14, ["wednesday"])).toBe(day(14)); // nearest, rounding up
  });
});

describe("the six user patterns the design was chosen by", () => {
  it("never misses: every shot on time", () => {
    expect(history([0, 7, 14, 21, 28].map(day))).toEqual([
      "on time",
      "on time",
      "on time",
      "on time",
      "on time",
    ]);
  });

  it("always two days late: reads 2 after every time, and never drifts", () => {
    // Chaining on the previous ACTUAL shot made this read "on time" forever,
    // because each late shot became the new schedule.
    expect(history([2, 9, 16, 23, 30].map(day))).toEqual([
      "2 after",
      "2 after",
      "2 after",
      "2 after",
      "2 after",
    ]);
  });

  it("misses half the slots: every shot still on time", () => {
    // The accepted trade: a miss is an empty slot, not lateness. You did not
    // take that one late — you did not take it.
    expect(history([0, 14, 28, 42].map(day))).toEqual([
      "on time",
      "on time",
      "on time",
      "on time",
    ]);
  });

  it("only the first shot is off: nothing after it is marked", () => {
    // The scenario that killed every chained design.
    expect(history([-1, 7, 14, 21, 28].map(day))).toEqual([
      "1 before",
      "on time",
      "on time",
      "on time",
      "on time",
    ]);
  });

  it("chaotic — late, early, a skip, then back on: each judged alone", () => {
    expect(history([0, 10, 13, 35, 42].map(day))).toEqual([
      "on time",
      "3 after",
      "1 before",
      "on time",
      "on time",
    ]);
  });

  it("always FOUR days late: reads as 3 before, the known sign inversion", () => {
    // Past the midpoint the sign flips, because the shot really is nearer next
    // week's slot than last week's. Not a bug to fix in the maths — their shot
    // day is wrong, and this is the only vocabulary the data has to say so.
    // Pinned so the limitation cannot be "fixed" by accident.
    expect(history([4, 11, 18, 25].map(day))).toEqual([
      "3 before",
      "3 before",
      "3 before",
      "3 before",
    ]);
  });
});

/** The profile shape planShot reads — named so fixtures narrow their weekdays. */
type PlanProfile = NonNullable<Parameters<typeof planShot>[0]["profile"]>;

describe("scheduleMode", () => {
  it("answers 'did I hit my day' only with a weekly rhythm AND a shot day", () => {
    expect(scheduleMode(["wednesday"], 7)).toBe("grid");
    expect(scheduleMode(["wednesday"], 14)).toBe("grid");
    expect(scheduleMode(["wednesday"], 28)).toBe("grid");
  });

  it("answers 'was my gap right' for any cadence a weekday cannot describe", () => {
    // Shot day is irrelevant here, set or not — the grid would walk across the
    // week, so the weekday means nothing. The UI greys the control out to say so.
    expect(scheduleMode(undefined, 10)).toBe("rolling");
    expect(scheduleMode(["wednesday"], 10)).toBe("rolling");
    expect(scheduleMode(["wednesday"], 3)).toBe("rolling");
  });

  it("answers nothing for a weekly rhythm with no shot day", () => {
    // Deliberate, not an oversight. Rolling would work mechanically and would
    // under-report: someone consistently on Fridays who meant Wednesdays reads
    // "on time" every week. True, and useless.
    expect(scheduleMode(undefined, 7)).toBe("none");
    expect(scheduleMode(undefined, 14)).toBe("none");
  });

  it("answers nothing without a usable interval", () => {
    expect(scheduleMode(["wednesday"], undefined)).toBe("none");
    expect(scheduleMode(["wednesday"], 0)).toBe("none");
    expect(scheduleMode(["wednesday"], 7.5)).toBe("none");
    expect(scheduleMode(["wednesday"], 400)).toBe("none");
  });
});

describe("nextShotAfter", () => {
  const shots = [
    { id: "a", date: "2026-09-01" },
    { id: "b", date: "2026-09-08" },
    { id: "c", date: "2026-09-15" },
  ];

  it("answers with the NEAREST later shot, not merely a later one", () => {
    // The settled block uses this to say where the window stops. Reaching past
    // the next shot would claim a span covering somebody else's interval.
    expect(nextShotAfter("2026-09-01", shots)?.id).toBe("b");
    expect(nextShotAfter("2026-09-08", shots)?.id).toBe("c");
  });

  it("answers with nothing when this is the most recent shot", () => {
    // Not an unhandled case: the window has no end, so the form shows no
    // boundary rather than inventing one.
    expect(nextShotAfter("2026-09-15", shots)).toBeUndefined();
    expect(nextShotAfter("2026-10-01", shots)).toBeUndefined();
  });

  it("excludes the shot being edited, so it cannot follow itself", () => {
    expect(nextShotAfter("2026-09-01", shots, "b")?.id).toBe("c");
  });

  it("leaves a same-day shot to previousShotBefore, never claiming it twice", () => {
    // The complement rule, pinned from BOTH sides because neither function is
    // meaningful alone: previousShotBefore deliberately counts a shot on the
    // same civil date as the one before. If this admitted it too, a single
    // entry would be both the predecessor and the successor of another, and
    // the settled block's window would start and end on the same shot.
    const sameDay = [
      { id: "earlier", date: "2026-09-08" },
      { id: "later", date: "2026-09-08" },
    ];
    expect(previousShotBefore("2026-09-08", sameDay, "later")?.id).toBe("earlier");
    expect(nextShotAfter("2026-09-08", sameDay, "later")).toBeUndefined();
  });
});

describe("previousShotBefore — editing one of two same-date shots", () => {
  // Decided by Alec 2026-12-18: the shot a shot asks about is the one logged
  // right before it (n-1). Two shots on one date (a split dose) used to find
  // EACH OTHER as the previous shot when edited, so the first half could never
  // again ask about the shot before the pair.
  const x = { id: "x", date: "2026-09-01" };
  const a = { id: "a", date: "2026-09-08" };
  const b = { id: "b", date: "2026-09-08" };

  it("the first-logged half reaches back to the shot before the pair", () => {
    expect(previousShotBefore("2026-09-08", [x, a, b], "a")?.id).toBe("x");
  });

  it("the second-logged half still finds the first half", () => {
    expect(previousShotBefore("2026-09-08", [x, a, b], "b")?.id).toBe("a");
  });

  it("a new shot on that date still finds the last-logged half", () => {
    expect(previousShotBefore("2026-09-08", [x, a, b])?.id).toBe("b");
  });

  it("goes by time when the halves carry times, not by logging order", () => {
    const pm = { id: "pm", date: "2026-09-08", time: "20:00" };
    const am = { id: "am", date: "2026-09-08", time: "08:00" };
    // Logged evening first, but the morning one came first in the day.
    expect(previousShotBefore("2026-09-08", [x, pm, am], "am")?.id).toBe("x");
    expect(previousShotBefore("2026-09-08", [x, pm, am], "pm")?.id).toBe("am");
  });

  it("a half re-dated onto another shot's date sorts after it", () => {
    // The edited shot's place among same-date shots comes from where it is
    // stored, so a shot moved onto a day that already has one is the later of
    // the two only if it was logged later.
    const c = { id: "c", date: "2026-09-15" };
    expect(previousShotBefore("2026-09-08", [x, a, c], "c")?.id).toBe("a");
    expect(previousShotBefore("2026-09-08", [x, c, a], "c")?.id).toBe("x");
  });
});

describe("previousShotBefore — same-date ties", () => {
  it("answers with the LAST-logged shot when two share a date", () => {
    // A split dose is a real protocol — left then right, one civil date — and
    // this function no longer answers only "what date". Its return value
    // decides which ROW the soreness answers are written onto, so keeping the
    // FIRST match pointed them at the earlier entry while History's top row for
    // that date was the other one, and the second shot could never be asked
    // about at all.
    //
    // With NO times these are an exact tie for `compareShotsChrono` too, which
    // reports a tie as a tie and lets `sortShots` break it by stored order —
    // so both functions take the last, and they agree.
    //
    // Note what the complement test above does NOT cover: it passes `exceptId`,
    // which removes the tied shot before any comparison happens. Reverting this
    // to `>` left the entire suite green until this case existed.
    const splitDose = [
      { id: "left", date: "2026-09-08" },
      { id: "right", date: "2026-09-08" },
    ];
    expect(previousShotBefore("2026-09-15", splitDose)?.id).toBe("right");
    // And on the date itself, where both are still candidates.
    expect(previousShotBefore("2026-09-08", splitDose)?.id).toBe("right");
  });

  it("agrees with History when a same-date pair carries TIMES", () => {
    // The half the old comment got wrong. It claimed `sortShots` "breaks the
    // same tie the same way", but a same-date pair with different times was
    // never a tie for `compareShotsChrono` — it compares date AND time. So the
    // two functions picked opposite rows, and the old `.date >= .date` compare
    // took whichever happened to be last in the ARRAY.
    //
    // Logged out of time order, which is what makes this reachable: you log the
    // evening shot, then go back and add the morning one you forgot.
    const splitDose = [
      { id: "evening", date: "2026-09-08", time: "20:00" },
      { id: "morning", date: "2026-09-08", time: "08:00" },
    ];
    expect(previousShotBefore("2026-09-15", splitDose)?.id).toBe("evening");
    expect(sortShots(splitDose as ShotEntry[], "newest")[0]?.id).toBe("evening");
    // Stated as the invariant rather than as two coincidental literals: these
    // must not be able to disagree again, whatever the fixture.
    expect(previousShotBefore("2026-09-15", splitDose)?.id).toBe(
      sortShots(splitDose as ShotEntry[], "newest")[0]?.id,
    );
  });

  it("still prefers the later TIME when the array order already agrees", () => {
    // The mirror of the case above, so the test cannot pass merely by taking
    // the FIRST element instead of the last — which is what a naive fix does,
    // and it would be wrong here.
    const splitDose = [
      { id: "morning", date: "2026-09-08", time: "08:00" },
      { id: "evening", date: "2026-09-08", time: "20:00" },
    ];
    expect(previousShotBefore("2026-09-15", splitDose)?.id).toBe("evening");
  });

  it("treats a missing time as 00:00, not as later than a real one", () => {
    // `compareShotsChrono`'s documented rule, inherited rather than restated.
    // A shot with no time logged AFTER one at 09:00 must not outrank it.
    const pair = [
      { id: "timed", date: "2026-09-08", time: "09:00" },
      { id: "untimed", date: "2026-09-08" },
    ];
    expect(previousShotBefore("2026-09-15", pair)?.id).toBe("timed");
  });
});

describe("plannedDateRolling", () => {
  const gaps = (actuals: string[], interval: number) =>
    actuals.map((a, i) => {
      const planned = plannedDateRolling(actuals[i - 1], interval);
      if (!planned) return "first shot";
      const delta = daysFromPlanned({ date: a, plannedFor: planned })!;
      return delta === 0
        ? "on time"
        : delta > 0
          ? `${delta} after`
          : `${-delta} before`;
    });

  it("has no planned date for the first shot", () => {
    expect(plannedDateRolling(undefined, 10)).toBeUndefined();
  });

  it("reads a steady rhythm as on time", () => {
    expect(gaps([day(0), day(10), day(20), day(30)], 10)).toEqual([
      "first shot",
      "on time",
      "on time",
      "on time",
    ]);
  });

  it("shows a consistently long gap every time, rather than absorbing it", () => {
    expect(gaps([day(0), day(12), day(24), day(36)], 10)).toEqual([
      "first shot",
      "2 after",
      "2 after",
      "2 after",
    ]);
  });

  it("does not cascade: one late shot, then back on rhythm", () => {
    // The property that makes chaining safe HERE, where it was not safe for the
    // grid: this measures the gap, so a late shot moves the next expectation by
    // exactly the amount it should.
    expect(gaps([day(0), day(13), day(23), day(33)], 10)).toEqual([
      "first shot",
      "3 after",
      "on time",
      "on time",
    ]);
  });

  it("marks a skipped cycle once, then recovers", () => {
    expect(gaps([day(0), day(10), day(30), day(40)], 10)).toEqual([
      "first shot",
      "on time",
      "10 after",
      "on time",
    ]);
  });

  it("refuses an interval it cannot use", () => {
    expect(plannedDateRolling(day(0), 0)).toBeUndefined();
    expect(plannedDateRolling(day(0), 7.5)).toBeUndefined();
    expect(plannedDateRolling("nope", 10)).toBeUndefined();
  });
});

describe("planShot — the one entry point", () => {
  const grid: PlanProfile = { shotDays: ["wednesday"], intervalDays: 7 };

  it("answers nothing when the settings answer no question", () => {
    expect(planShot({ date: WED, profile: {} })).toEqual({});
    expect(planShot({ date: WED, profile: { intervalDays: 7 } })).toEqual({});
    expect(planShot({ date: WED, profile: { shotDays: ["wednesday"] } })).toEqual(
      {},
    );
  });

  it("establishes a grid anchor once, and hands it back to be persisted", () => {
    expect(planShot({ date: day(-1), profile: grid })).toEqual({
      plannedFor: WED,
      anchorToPersist: WED,
    });
  });

  it("uses a frozen anchor without re-establishing one", () => {
    expect(
      planShot({
        date: day(8),
        profile: { ...grid, scheduleAnchor: WED },
      }),
    ).toEqual({ plannedFor: day(7) });
  });

  it("STOPS using a frozen grid anchor the moment the interval leaves weeks", () => {
    // The bug this function exists to make unreachable. The weekly-multiple
    // guard lived only in establishAnchor, which runs once — so a user who set
    // 7 days, logged shots, then switched to 10 kept a weekday-snapped anchor
    // that described nothing, and every shot read "3 days before" forever.
    const anchor = establishAnchor("2026-08-09", ["wednesday"], 7)!;
    const rolling = planShot({
      date: "2026-08-19",
      previousShotDate: "2026-08-09",
      profile: {
        shotDays: ["wednesday"],
        intervalDays: 10,
        scheduleAnchor: anchor,
      },
    });
    // Rolling: one interval on from the previous shot, not the stale grid.
    expect(rolling).toEqual({ plannedFor: "2026-08-19" });
    expect(
      daysFromPlanned({ date: "2026-08-19", plannedFor: rolling.plannedFor }),
    ).toBe(0);
  });

  it("uses the previous shot for a rolling cadence, and nothing for the first", () => {
    const profile = { intervalDays: 10 };
    expect(planShot({ date: day(10), previousShotDate: WED, profile })).toEqual(
      {
        plannedFor: day(10),
      },
    );
    expect(planShot({ date: WED, profile })).toEqual({
      plannedFor: undefined,
    });
  });

  it("anchors the grid on the date it is given, not the one being saved", () => {
    // This test used to assert the anchor came from the EARLIEST shot, and that
    // was the defect rather than the contract: an anchor is re-derived whenever
    // the cadence changes, and the earliest shot is the same date before and
    // after — so the new cadence inherited the old grid's phase and every
    // subsequent shot froze a fixed, permanent offset. See anchorReferenceDate.
    expect(
      planShot({ date: day(7), anchorFrom: day(-1), profile: grid }),
    ).toEqual({ plannedFor: day(7), anchorToPersist: WED });
  });

  it("falls back to the shot being saved when given no reference", () => {
    expect(planShot({ date: day(7), profile: grid })).toEqual({
      plannedFor: day(7),
      anchorToPersist: day(7),
    });
  });
});

describe("planShot at the edge of the supported range", () => {
  it("returns no anchor when it could not produce a planned date", () => {
    // `establishAnchor` can succeed while `plannedDateFor` refuses: the rounded
    // slot lands up to half an interval past the shot, so a year-long cadence
    // near the top of the range overshoots it. Persisting the anchor anyway
    // froze the grid to a shot carrying no planned date of its own — and the
    // anchor has no UI to inspect or reset, so that state is unrepairable.
    //
    // Built relative to the range rather than from fixed dates, because the
    // upper bound is today + 1 year and moves every day; hardcoding would make
    // this pass today and rot silently.
    const max = shotDateRange().max;
    const anchor = snapToWeekday(addDaysCivil(max, -360), "wednesday")!;
    const date = addDaysCivil(anchor, 200); // rounds to slot 1, i.e. anchor + 364

    // The premise: both dates are storable, and the anchor itself is fine.
    expect(isShotDateInRange(anchor)).toBe(true);
    expect(isShotDateInRange(date)).toBe(true);
    expect(establishAnchor(anchor, ["wednesday"], 364)).toBe(anchor);
    // But the slot it would plan is not.
    expect(plannedDateFor(date, anchor, 364, ["wednesday"])).toBeNull();

    // So nothing is returned — not a planned date, and not an anchor.
    expect(
      planShot({
        date,
        anchorFrom: anchor,
        profile: { shotDays: ["wednesday"], intervalDays: 364 },
      }),
    ).toEqual({});
  });
});

describe("anchorReferenceDate", () => {
  /** These cases are about picking the most recent date, not about the clock,
   *  so they pass a cutoff nothing reaches. Future-date exclusion has its own
   *  cases below, where the cutoff is the point. */
  const OPEN = "9999-12-31";

  it("is the shot being saved when it is the most recent thing known", () => {
    expect(
      anchorReferenceDate(
        day(7),
        [
          { id: "a", date: WED },
          { id: "b", date: day(-14) },
        ],
        OPEN,
      ),
    ).toBe(day(7));
  });

  it("is a later existing shot when this save is backdated", () => {
    // The case that rules out simply anchoring on the shot being saved: type in
    // a forgotten entry from months ago as your first save after changing
    // cadence, and the whole future grid would hang off it.
    expect(
      anchorReferenceDate(
        day(-90),
        [
          { id: "a", date: WED },
          { id: "b", date: day(7) },
        ],
        OPEN,
      ),
    ).toBe(day(7));
  });

  it("is the shot being saved when there is no history", () => {
    expect(anchorReferenceDate(WED, [], OPEN)).toBe(WED);
  });

  it("ignores a shot dated after the cutoff, so it cannot anchor the grid", () => {
    // A dose not yet taken is not evidence about anyone's rhythm. Letting it be
    // the maximum made one entry re-phase every later shot: swept over 7280
    // combinations, 4126 shifted a planned date and 2023 inverted its sign.
    expect(
      anchorReferenceDate(
        WED,
        [{ id: "future", date: day(300) }],
        day(0),
      ),
    ).toBe(WED);
  });

  it("clamps the shot being saved too, not only the history", () => {
    expect(anchorReferenceDate(day(300), [], day(0))).toBe(day(0));
  });

  it("does not exclude any shot, including one being edited", () => {
    // Deliberate, and the opposite of previousShotDateBefore: a shot is still
    // part of the history the grid aligns to while you are editing it, and
    // excluding it made which shot you happened to open decide where the anchor
    // landed.
    expect(
      anchorReferenceDate(WED, [{ id: "a", date: day(7) }], OPEN),
    ).toBe(day(7));
  });
});

describe("plannedDateFor — an out-of-range winner is refused, not replaced", () => {
  it("returns null rather than promoting a farther weekday", () => {
    // The range check used to filter INSIDE the loop, which quietly promoted the
    // runner-up: with the nearest day's slot out of range and a farther day's
    // inside it, the shot froze against the farther day — a wrong "N days
    // later" instead of no planned date, and frozen means unrepairable.
    //
    // Found by searching for a case where the two behaviours differ, which also
    // showed WHERE it is reachable. Not at the upper bound: a slot lands within
    // half an interval of the shot, the interval caps at 365, and a shot cannot
    // be later than today — so a slot can never exceed today+182. The LOWER
    // bound has no such protection, because a shot may sit within half an
    // interval of 1900-01-01 and the slot rounds back past it.
    //
    // Measured: this froze 1900-02-11 onto a shot dated 1900-01-01, reading
    // "41 days later" forever.
    expect(
      plannedDateFor("1900-01-01", "1900-02-11", 84, ["sunday", "saturday"]),
    ).toBeNull();
  });
});

describe("daysFromPlanned", () => {
  it("is null when the shot has no planned date", () => {
    expect(daysFromPlanned({ date: WED })).toBeNull();
  });

  it("signs the difference: positive after, negative before", () => {
    expect(daysFromPlanned({ date: day(2), plannedFor: WED })).toBe(2);
    expect(daysFromPlanned({ date: day(-2), plannedFor: WED })).toBe(-2);
    expect(daysFromPlanned({ date: WED, plannedFor: WED })).toBe(0);
  });

  it("is null rather than NaN for an unparseable pair", () => {
    expect(daysFromPlanned({ date: "nope", plannedFor: WED })).toBeNull();
  });
});

describe("previousShotDateBefore", () => {
  it("treats a shot on the SAME day as the one before this one", () => {
    // `>=` skipped it and reached past to the shot before that, freezing a
    // planned date measured from the wrong reference. Two entries on one day is
    // a plausible mis-log, and the value is frozen — only a hand edit repairs it.
    expect(
      previousShotDateBefore("2026-08-12", [
        { id: "old", date: "2026-08-05" },
        { id: "same", date: "2026-08-12" },
      ]),
    ).toBe("2026-08-12");
  });

  it("never lets the shot being edited be its own predecessor", () => {
    expect(
      previousShotDateBefore(
        "2026-08-12",
        [
          { id: "old", date: "2026-08-05" },
          { id: "self", date: "2026-08-12" },
        ],
        "self",
      ),
    ).toBe("2026-08-05");
  });

  it("ignores anything after the shot being saved", () => {
    expect(
      previousShotDateBefore("2026-08-12", [
        { id: "later", date: "2026-08-19" },
        { id: "earlier", date: "2026-08-05" },
      ]),
    ).toBe("2026-08-05");
  });

  it("is undefined for the first shot on record", () => {
    expect(previousShotDateBefore("2026-08-12", [])).toBeUndefined();
  });
});
