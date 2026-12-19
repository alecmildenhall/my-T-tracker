import { describe, expect, it } from "vitest";
import type { ShotEntry } from "../../types/shot";
import { OPTIONAL_FIELDS, optionalField } from "../optionalFields";
import { offDaysTally, timingPoints } from "../trends";
import {
  answeredFields,
  fieldLevel,
  fieldsReadout,
  loggedPhrase,
  offDaysSegments,
  sinceLead,
  stripLabel,
  timingReadoutFull,
} from "../trendsFields";
import { formatDateForDisplay } from "../datetime";

const TODAY = "2026-12-17";
const fmt = (d: string) => formatDateForDisplay(d, TODAY);
const BLEEDING = optionalField("bleeding");
const CRAMPING = optionalField("cramping");
const BOTH = [...OPTIONAL_FIELDS];

let n = 0;
const shot = (date: string, extra: Partial<ShotEntry> = {}): ShotEntry => ({
  id: `s${++n}`,
  date,
  ...extra,
});

describe("fieldLevel", () => {
  it("maps each answer to its rung, 0 for None, and leaves an unanswered field null", () => {
    expect(fieldLevel(shot("2026-12-01", { bleeding: "none" }), BLEEDING)).toBe(0);
    expect(fieldLevel(shot("2026-12-01", { bleeding: "spotting" }), BLEEDING)).toBe(1);
    expect(fieldLevel(shot("2026-12-01", { bleeding: "light" }), BLEEDING)).toBe(2);
    expect(fieldLevel(shot("2026-12-01", { bleeding: "heavy" }), BLEEDING)).toBe(3);
    expect(fieldLevel(shot("2026-12-01", { cramping: "mild" }), CRAMPING)).toBe(1);
    expect(fieldLevel(shot("2026-12-01", { cramping: "moderate" }), CRAMPING)).toBe(2);
    expect(fieldLevel(shot("2026-12-01", { cramping: "severe" }), CRAMPING)).toBe(3);
    // Silence is not "none": never imputed.
    expect(fieldLevel(shot("2026-12-01"), BLEEDING)).toBeNull();
  });

  it("treats a value this build cannot read as unanswered", () => {
    const odd = shot("2026-12-01", { bleeding: "gushing" as never });
    expect(fieldLevel(odd, BLEEDING)).toBeNull();
  });
});

describe("answeredFields", () => {
  it("keeps only the fields with at least one answer, None included, in their fixed order", () => {
    const shots = [shot("2026-12-01", { cramping: "none" }), shot("2026-12-08")];
    expect(answeredFields(shots, BOTH).map((f) => f.id)).toEqual(["cramping"]);
    expect(
      answeredFields([...shots, shot("2026-12-09", { bleeding: "light" })], BOTH).map(
        (f) => f.id,
      ),
    ).toEqual(["bleeding", "cramping"]);
  });
});

describe("loggedPhrase", () => {
  it("names each answered field in plain words", () => {
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "light", cramping: "mild" }), BOTH),
    ).toBe("light bleeding and mild cramping");
    expect(loggedPhrase(shot("2026-12-01", { bleeding: "spotting" }), BOTH)).toBe(
      "spotting",
    );
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "none", cramping: "severe" }), BOTH),
    ).toBe("no bleeding and severe cramping");
  });

  it("joins two Nones with 'or'", () => {
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "none", cramping: "none" }), BOTH),
    ).toBe("no bleeding or cramping");
  });

  it("is null when nothing is answered, and ignores fields not passed in (switched off)", () => {
    expect(loggedPhrase(shot("2026-12-01"), BOTH)).toBeNull();
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "heavy" }), [CRAMPING]),
    ).toBeNull();
  });
});

describe("sinceLead", () => {
  it("counts the days back to the previous logged shot", () => {
    const a = shot("2026-12-01");
    const b = shot("2026-12-08");
    expect(sinceLead(b, [a, b])).toBe("In the 7 days since your previous shot");
  });

  it("says 'the day' for a one-day gap", () => {
    const a = shot("2026-12-01");
    const b = shot("2026-12-02");
    expect(sinceLead(b, [a, b])).toBe("In the day since your previous shot");
  });

  it("says 'Before this shot' when no earlier shot is logged", () => {
    const a = shot("2026-12-01");
    expect(sinceLead(a, [a, shot("2026-12-08")])).toBe("Before this shot");
  });

  it("omits the lead for the second shot of a day, which asks nothing about the days before", () => {
    const a = shot("2026-12-01");
    const b = shot("2026-12-01");
    expect(sinceLead(b, [a, b])).toBeNull();
  });

  it("finds the previous shot in the WHOLE log, not just the shots in view", () => {
    // The caller passes every shot; a range that starts after the previous
    // shot must not turn the count into "Before this shot".
    const old = shot("2026-06-01");
    const b = shot("2026-12-08");
    expect(sinceLead(b, [b, old])).toBe("In the 190 days since your previous shot");
  });
});

describe("timingReadoutFull", () => {
  const prev = shot("2026-12-02");
  const point = (extra: Partial<ShotEntry>) => {
    const s = shot("2026-12-13", { plannedFor: "2026-12-09", ...extra });
    return { p: timingPoints([s])[0], all: [prev, s] };
  };

  it("joins timing, mood and the fields in one paragraph, led by the date", () => {
    const { p, all } = point({ offDays: "none", bleeding: "heavy", cramping: "moderate" });
    expect(timingReadoutFull(p, BOTH, all, TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. In the 11 days since your previous shot, mood and energy felt fine, with heavy bleeding and moderate cramping.`,
    );
  });

  it("says where the off days were, briefly", () => {
    const { p, all } = point({ offDays: "right-before" });
    expect(timingReadoutFull(p, BOTH, all, TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. In the 11 days since your previous shot, mood or energy felt off in the last few days.`,
    );
    const after = point({ offDays: "right-after" });
    expect(timingReadoutFull(after.p, BOTH, after.all, TODAY)).toMatch(
      /mood or energy felt off right after the previous shot\.$/,
    );
  });

  it("names the fields alone when mood wasn't answered, and says so", () => {
    const { p, all } = point({ bleeding: "spotting" });
    expect(timingReadoutFull(p, BOTH, all, TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. In the 11 days since your previous shot, you logged spotting. Mood and energy weren't answered.`,
    );
  });

  it("says only the timing and the missing mood when nothing was answered", () => {
    const { p, all } = point({});
    expect(timingReadoutFull(p, BOTH, all, TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. Mood and energy weren't answered.`,
    );
  });

  it("leaves out a field that is switched off, even if it holds an answer", () => {
    const { p, all } = point({ offDays: "none", bleeding: "heavy" });
    expect(timingReadoutFull(p, [], all, TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. In the 11 days since your previous shot, mood and energy felt fine.`,
    );
  });

  it("never gives the planned date, only the difference", () => {
    const { p, all } = point({ offDays: "none" });
    expect(timingReadoutFull(p, BOTH, all, TODAY)).not.toMatch(
      new RegExp(fmt("2026-12-09")),
    );
  });
});

describe("fieldsReadout (no rhythm)", () => {
  it("counts the days since the previous shot and lists what was logged", () => {
    const a = shot("2026-12-02");
    const b = shot("2026-12-13", { bleeding: "light", cramping: "mild" });
    expect(fieldsReadout(b, BOTH, [a, b], TODAY)).toBe(
      `${fmt("2026-12-13")}: in the 11 days since your previous shot, you logged light bleeding and mild cramping.`,
    );
  });

  it("starts with 'before this shot' on a first shot", () => {
    const a = shot("2026-12-02", { cramping: "none", bleeding: "none" });
    expect(fieldsReadout(a, BOTH, [a], TODAY)).toBe(
      `${fmt("2026-12-02")}: before this shot, you logged no bleeding or cramping.`,
    );
  });

  it("says which fields went unanswered, by name", () => {
    const a = shot("2026-12-02");
    expect(fieldsReadout(a, BOTH, [a], TODAY)).toBe(
      `${fmt("2026-12-02")}: bleeding and cramping weren't answered for this shot.`,
    );
    expect(fieldsReadout(a, [CRAMPING], [a], TODAY)).toBe(
      `${fmt("2026-12-02")}: cramping wasn't answered for this shot.`,
    );
  });
});

describe("offDaysSegments", () => {
  const tally = (answers: ShotEntry["offDays"][]) =>
    offDaysTally(answers.map((offDays) => shot("2026-12-01", { offDays })));

  it("lists only answers given, most common first, and marks the top one", () => {
    const segs = offDaysSegments(
      tally(["right-before", "right-before", "right-after", "none", "here-and-there", undefined]),
      false,
    );
    expect(segs.map((s) => [s.label, s.count, s.tone])).toEqual([
      ["Right before", 2, "top"],
      ["Right after", 1, "rest"],
      ["Here and there", 1, "rest"],
    ]);
  });

  it("orders a tie by the interval, right after before here-and-there", () => {
    const segs = offDaysSegments(tally(["here-and-there", "right-after"]), false);
    expect(segs.map((s) => s.label)).toEqual(["Right after", "Here and there"]);
  });

  it("marks every answer tied for most common, not just the first", () => {
    const segs = offDaysSegments(
      tally(["here-and-there", "right-before", "right-before", "here-and-there", "most-of-the-time"]),
      false,
    );
    expect(segs.map((s) => [s.label, s.tone])).toEqual([
      ["Here and there", "top"],
      ["Right before", "top"],
      ["Most days", "rest"],
    ]);
  });

  it("marks all of them when every answer is tied", () => {
    const segs = offDaysSegments(tally(["right-after", "most-of-the-time", "none"]), true);
    expect(segs.map((s) => [s.label, s.tone])).toEqual([
      ["Right after", "top"],
      ["Most days", "top"],
      ["Felt fine", "fine"],
    ]);
  });

  it("adds 'Felt fine' last only when asked to, for someone with no timing chart", () => {
    const t = tally(["most-of-the-time", "none", "none"]);
    expect(offDaysSegments(t, false).map((s) => s.label)).toEqual(["Most days"]);
    expect(offDaysSegments(t, true).map((s) => [s.label, s.count, s.tone])).toEqual([
      ["Most days", 1, "top"],
      ["Felt fine", 2, "fine"],
    ]);
  });

  it("is empty when no answer was off", () => {
    expect(offDaysSegments(tally(["none", "none"]), true)).toEqual([]);
    expect(offDaysSegments(tally([]), true)).toEqual([]);
  });
});

describe("stripLabel", () => {
  it("points at the picked shot with a rhythm, and at each shot without one", () => {
    expect(stripLabel(BLEEDING, true)).toBe("Bleeding before this shot");
    expect(stripLabel(CRAMPING, true)).toBe("Cramping before this shot");
    expect(stripLabel(BLEEDING, false)).toBe("Bleeding before each shot");
    expect(stripLabel(CRAMPING, false)).toBe("Cramping before each shot");
  });
});
