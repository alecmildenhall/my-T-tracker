import { describe, it, expect } from "vitest";
import { offDaysWindowDays, sinceWindowLine } from "../offDaysWindow";
import { formatDateForDisplay } from "../datetime";

const shot = (id: string, date: string) => ({ id, date });

describe("offDaysWindowDays", () => {
  it("measures back to the most recent earlier shot", () => {
    const shots = [
      shot("a", "2026-07-01"),
      shot("b", "2026-08-12"),
      shot("c", "2026-06-01"),
    ];
    expect(offDaysWindowDays(shots, "2026-08-25")).toBe(13);
  });

  it("ignores shots after the one being logged", () => {
    // Backdating an entry asks about the gap before IT, not before today.
    const shots = [shot("a", "2026-08-12"), shot("b", "2026-09-30")];
    expect(offDaysWindowDays(shots, "2026-08-19")).toBe(7);
  });

  it("has no window for the first shot", () => {
    // Not a failure: the question is still asked, because someone logging their
    // first shot here may have been injecting for years. The app just cannot
    // name the span, so it says nothing rather than guessing.
    expect(offDaysWindowDays([], "2026-08-25")).toBeNull();
  });

  it("measures a same-day repeat as zero, not as unknown", () => {
    // This returned `null` once, which made "the gap is zero" indistinguishable
    // from "there is no previous shot" — and they render the same, so the one
    // case the app knows EXACTLY looked like the case it knows nothing about.
    // `null` is for unknowable only.
    const shots = [shot("a", "2026-08-25")];
    expect(offDaysWindowDays(shots, "2026-08-25")).toBe(0);
  });

  it("does not let a shot be its own predecessor when edited", () => {
    const shots = [shot("a", "2026-08-12"), shot("b", "2026-08-25")];
    expect(offDaysWindowDays(shots, "2026-08-25", "b")).toBe(13);
  });

  it("says nothing for a date it cannot parse", () => {
    // Every date is unparseable halfway through being typed, and a date input
    // reports partial values. A guess here would flicker a wrong span.
    const shots = [shot("a", "2026-08-12")];
    for (const bad of ["", "2026-08", "not-a-date", "0008-08-05", "9999-01-01"]) {
      expect(offDaysWindowDays(shots, bad)).toBeNull();
    }
  });

  it("ignores a stored date outside the supported range", () => {
    // Storage is lenient, so a legacy out-of-range date can sit in the list.
    // Measuring from it would print a span in the thousands of days.
    const shots = [shot("a", "0999-01-01")];
    expect(offDaysWindowDays(shots, "2026-08-25")).toBeNull();
  });
});

describe("sinceWindowLine", () => {
  it("names both shots by date, relative to THIS one", () => {
    // Relative to the shot being logged, never to now: a backdated entry must
    // still read true, which "ago" or "today" would not.
    const l = sinceWindowLine("2026-08-12", "2026-08-19");
    expect(l).toBe(
      `From your previous shot, on ${formatDateForDisplay("2026-08-12")}, until this one, on ${formatDateForDisplay("2026-08-19")}`,
    );
    expect(l).not.toMatch(/ago|today|last shot|·/);
  });

  it("leaves this shot's date out while it is not a real date yet", () => {
    expect(sinceWindowLine("2026-08-12", "")).toBe(
      `From your previous shot, on ${formatDateForDisplay("2026-08-12")}, until this one`,
    );
  });

  it("says so when there is no earlier shot", () => {
    // A first entry still asks: the person may have been injecting for years
    // before using the app, so the days before this shot are real.
    expect(sinceWindowLine(null, "2026-08-19")).toBe(
      "No earlier shot logged, so this covers the days before this one.",
    );
  });
});
