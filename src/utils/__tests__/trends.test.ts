import { describe, expect, it } from "vitest";
import type { ShotEntry } from "../../types/shot";
import {
  availableRanges,
  effectiveRange,
  feltOff,
  offDaysHeadline,
  offDaysTally,
  shotsInRange,
  shotsLoggedSentence,
  timingHeadline,
  timingPoints,
  timingReadout,
} from "../trends";

const TODAY = "2026-12-17";
let n = 0;
const shot = (date: string, extra: Partial<ShotEntry> = {}): ShotEntry => ({
  id: `s${++n}`,
  date,
  ...extra,
});

describe("ranges", () => {
  it("offers only ranges shorter than the logged span, so no range shows the same data as All", () => {
    // 100 days of history: 3 months (91) fits inside it, 6 months does not.
    const shots = [shot("2026-09-08"), shot("2026-12-17")];
    expect(availableRanges(shots, TODAY).map((r) => r.id)).toEqual(["3m"]);
  });

  it("offers nothing but All when the history is shorter than every range", () => {
    expect(availableRanges([shot("2026-12-01")], TODAY)).toEqual([]);
    expect(availableRanges([], TODAY)).toEqual([]);
  });

  it("measures the span from the EARLIEST shot whatever order the list is in", () => {
    const shots = [shot("2026-12-17"), shot("2025-12-01")];
    expect(availableRanges(shots, TODAY).map((r) => r.id)).toEqual([
      "3m",
      "6m",
      "1y",
    ]);
  });

  it("falls back to All when the chosen range is not on offer", () => {
    const shots = [shot("2026-11-01")];
    expect(effectiveRange("6m", shots, TODAY)).toBe("all");
    const long = [shot("2025-01-01")];
    expect(effectiveRange("6m", long, TODAY)).toBe("6m");
  });

  it("keeps shots on the boundary day and drops older ones, sorted oldest first", () => {
    // 91 days before Dec 17 is Sep 17.
    const shots = [
      shot("2026-12-10"),
      shot("2026-09-17"),
      shot("2026-09-16"),
    ];
    expect(shotsInRange(shots, "3m", TODAY).map((s) => s.date)).toEqual([
      "2026-09-17",
      "2026-12-10",
    ]);
    expect(shotsInRange(shots, "all", TODAY)).toHaveLength(3);
  });
});

describe("shotsLoggedSentence", () => {
  it("names the range when one applies", () => {
    expect(shotsLoggedSentence(25, "6m")).toBe(
      "25 shots logged in the last 6 months.",
    );
    expect(shotsLoggedSentence(52, "1y")).toBe(
      "52 shots logged in the last year.",
    );
  });

  it("says nothing about a range for All, and is singular for one", () => {
    expect(shotsLoggedSentence(1, "all")).toBe("1 shot logged.");
  });
});

describe("feltOff", () => {
  it("separates fine, off and not answered — silence is never 'fine'", () => {
    expect(feltOff(shot("2026-12-01", { offDays: "none" }))).toBe(false);
    expect(feltOff(shot("2026-12-01", { offDays: "right-before" }))).toBe(true);
    expect(feltOff(shot("2026-12-01"))).toBeNull();
  });

  it("treats an unrecognised stored value as not answered rather than off", () => {
    const odd = { ...shot("2026-12-01"), offDays: "weird" } as unknown as ShotEntry;
    expect(feltOff(odd)).toBeNull();
  });
});

describe("timing", () => {
  it("keeps only shots with a planned date, oldest first, with the signed gap", () => {
    const pts = timingPoints([
      shot("2026-12-10", { plannedFor: "2026-12-09" }),
      shot("2026-12-01"),
      shot("2026-12-02", { plannedFor: "2026-12-02" }),
    ]);
    expect(pts.map((p) => [p.shot.date, p.daysFrom])).toEqual([
      ["2026-12-02", 0],
      ["2026-12-10", 1],
    ]);
  });

  it("writes the headline as a plain sentence in each of its three shapes", () => {
    const on = (d: string) => shot(d, { plannedFor: d });
    const late = shot("2026-12-10", { plannedFor: "2026-12-09" });
    expect(timingHeadline(timingPoints([on("2026-12-01")]))).toBe(
      "Your shot was taken on the planned day.",
    );
    expect(
      timingHeadline(timingPoints([on("2026-12-01"), on("2026-12-08")])),
    ).toBe("All 2 shots were taken on the planned day.");
    expect(timingHeadline(timingPoints([on("2026-12-01"), late]))).toBe(
      "1 of 2 shots were taken on the planned day.",
    );
    expect(timingHeadline(timingPoints([late]))).toBe(
      "Your shot wasn't taken on the planned day.",
    );
    expect(timingHeadline(timingPoints([late, late]))).toBe(
      "None of your 2 shots were taken on the planned day.",
    );
  });

  it("reads a tapped shot as the difference only, never the planned date", () => {
    const [p] = timingPoints([
      shot("2026-12-10", { plannedFor: "2026-12-08", offDays: "right-before" }),
    ]);
    expect(timingReadout(p)).toBe(
      "taken 2 days later than planned, and your mood or energy felt off in the days right before it",
    );
    expect(timingReadout(p)).not.toMatch(/Dec 8/);
  });

  it("says 'felt fine' rather than a negative, and leaves out an unanswered question", () => {
    const [fine] = timingPoints([
      shot("2026-12-07", { plannedFor: "2026-12-08", offDays: "none" }),
    ]);
    expect(timingReadout(fine)).toBe(
      "taken 1 day earlier than planned, and your mood and energy felt fine before it",
    );
    const [silent] = timingPoints([
      shot("2026-12-08", { plannedFor: "2026-12-08" }),
    ]);
    expect(timingReadout(silent)).toBe("taken on the planned day");
  });
});

describe("off days", () => {
  it("counts each answer, ignoring unanswered shots", () => {
    const t = offDaysTally([
      shot("2026-12-01", { offDays: "right-before" }),
      shot("2026-12-08", { offDays: "right-before" }),
      shot("2026-12-15", { offDays: "none" }),
      shot("2026-12-16"),
    ]);
    expect(t.answered).toBe(3);
    expect(t.counts["right-before"]).toBe(2);
    expect(t.counts.none).toBe(1);
    expect(t.counts["most-of-the-time"]).toBe(0);
  });

  it("names the most common off pattern, not 'Not really'", () => {
    const t = offDaysTally([
      shot("2026-12-01", { offDays: "none" }),
      shot("2026-12-02", { offDays: "none" }),
      shot("2026-12-03", { offDays: "right-after" }),
    ]);
    expect(offDaysHeadline(t)).toBe(
      "When your mood or energy felt off, it was most often in the days right after a shot.",
    );
  });

  it("has a sentence for never feeling off", () => {
    const t = offDaysTally([shot("2026-12-01", { offDays: "none" })]);
    expect(offDaysHeadline(t)).toBe(
      "Your mood and energy didn't feel off before any shot.",
    );
  });
});
