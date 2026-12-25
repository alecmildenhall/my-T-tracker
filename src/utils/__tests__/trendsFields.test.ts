import { describe, expect, it } from "vitest";
import type { ShotEntry } from "../../types/shot";
import { OPTIONAL_FIELDS, optionalField } from "../optionalFields";
import { offDaysTally, timingPoints } from "../trends";
import {
  answeredFields,
  fieldLevel,
  fieldSummary,
  fieldsCallout,
  loggedPhrase,
  offDaysSegments,
  stripLabel,
  timingCallout,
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
    ).toBe("light menstrual bleeding and mild cramping");
    expect(loggedPhrase(shot("2026-12-01", { bleeding: "spotting" }), BOTH)).toBe(
      "spotting",
    );
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "none", cramping: "severe" }), BOTH),
    ).toBe("no spotting or menstrual bleeding, and severe cramping");
  });

  it("joins two Nones with 'or'", () => {
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "none", cramping: "none" }), BOTH),
    ).toBe("no spotting, menstrual bleeding or cramping");
  });

  // The shot site chart counts bleeding too, so no phrase here may say just
  // "bleeding" (Alec, 2026-12-25).
  it("always says which bleeding it means", () => {
    for (const bleeding of ["none", "spotting", "light", "heavy", undefined] as const) {
      for (const defs of [BOTH, [BLEEDING]]) {
        const s = fieldsCallout(shot("2026-12-01", { bleeding }), defs, TODAY);
        expect(s).toMatch(/spotting|menstrual/);
        expect(s.replace(/menstrual bleeding/g, "")).not.toMatch(/bleeding/i);
      }
    }
    expect(loggedPhrase(shot("2026-12-01", { bleeding: "none" }), [BLEEDING])).toBe(
      "no spotting or menstrual bleeding",
    );
  });

  it("is null when nothing is answered, and ignores fields not passed in (switched off)", () => {
    expect(loggedPhrase(shot("2026-12-01"), BOTH)).toBeNull();
    expect(
      loggedPhrase(shot("2026-12-01", { bleeding: "heavy" }), [CRAMPING]),
    ).toBeNull();
  });
});

describe("timingCallout", () => {
  const point = (extra: Partial<ShotEntry>, date = "2026-12-13", planned = "2026-12-09") =>
    timingPoints([shot(date, { plannedFor: planned, ...extra })])[0];

  it("says how the shot was timed, then how mood and energy felt before it", () => {
    expect(timingCallout(point({ offDays: "right-before" }), TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. Mood or energy felt off before it.`,
    );
    expect(timingCallout(point({ offDays: "none" }, "2026-12-08"), TODAY)).toBe(
      `${fmt("2026-12-08")}: taken 1 day earlier than planned. Mood and energy felt fine before it.`,
    );
    expect(timingCallout(point({ offDays: "none" }, "2026-12-09"), TODAY)).toBe(
      `${fmt("2026-12-09")}: taken on the planned day. Mood and energy felt fine before it.`,
    );
  });

  it("says so when mood and energy weren't answered, which is what a grey dot means", () => {
    expect(timingCallout(point({}), TODAY)).toBe(
      `${fmt("2026-12-13")}: taken 4 days later than planned. Mood and energy weren't answered.`,
    );
  });

  it("never gives the planned date, only the difference", () => {
    expect(timingCallout(point({ offDays: "none" }), TODAY)).not.toMatch(
      new RegExp(fmt("2026-12-09")),
    );
  });
});

describe("fieldsCallout (no rhythm)", () => {
  it("lists what was logged, led by the date", () => {
    const a = shot("2026-12-13", { bleeding: "light", cramping: "mild" });
    expect(fieldsCallout(a, BOTH, TODAY)).toBe(
      `${fmt("2026-12-13")}: light menstrual bleeding and mild cramping.`,
    );
    const b = shot("2026-12-02", { cramping: "none", bleeding: "none" });
    expect(fieldsCallout(b, BOTH, TODAY)).toBe(`${fmt("2026-12-02")}: no spotting, menstrual bleeding or cramping.`);
  });

  it("says which fields went unanswered, by name", () => {
    const a = shot("2026-12-02");
    expect(fieldsCallout(a, BOTH, TODAY)).toBe(
      `${fmt("2026-12-02")}: spotting or menstrual bleeding and cramping weren't answered.`,
    );
    expect(fieldsCallout(a, [CRAMPING], TODAY)).toBe(
      `${fmt("2026-12-02")}: cramping wasn't answered.`,
    );
  });
});

describe("offDaysSegments", () => {
  const tally = (answers: ShotEntry["offDays"][]) =>
    offDaysTally(answers.map((offDays) => shot("2026-12-01", { offDays })));

  it("lists every off answer in the interval's fixed order, zeros included, and marks the top one", () => {
    const segs = offDaysSegments(
      tally(["right-before", "right-before", "right-after", "none", "here-and-there", undefined]),
    );
    expect(segs.map((s) => [s.label, s.count, s.tone])).toEqual([
      ["Right after", 1, "rest"],
      ["Here and there", 1, "rest"],
      ["Right before", 2, "top"],
      ["Most days", 0, "rest"],
    ]);
  });

  it("marks every answer tied for most common, not just the first", () => {
    const segs = offDaysSegments(
      tally(["here-and-there", "right-before", "right-before", "here-and-there", "most-of-the-time"]),
    );
    expect(segs.map((s) => [s.label, s.tone])).toEqual([
      ["Right after", "rest"],
      ["Here and there", "top"],
      ["Right before", "top"],
      ["Most days", "rest"],
    ]);
  });

  it("never adds a 'Felt fine' column, so the chart only compares off answers (Alec, 2026-12-19)", () => {
    const t = tally(["most-of-the-time", "none", "none"]);
    expect(offDaysSegments(t).map((s) => [s.label, s.count, s.tone])).toEqual([
      ["Right after", 0, "rest"],
      ["Here and there", 0, "rest"],
      ["Right before", 0, "rest"],
      ["Most days", 1, "top"],
    ]);
  });

  it("is empty when no answer was off", () => {
    expect(offDaysSegments(tally(["none", "none"]))).toEqual([]);
    expect(offDaysSegments(tally([]))).toEqual([]);
  });
});

describe("stripLabel", () => {
  it("labels each strip on the no-rhythm card; under the timing dots a sentence names it instead", () => {
    // The headline above says "before"; with it the label is too long for a phone.
    expect(stripLabel(BLEEDING)).toBe("Spotting or menstrual bleeding");
    expect(stripLabel(CRAMPING)).toBe("Cramping");
  });
});

describe("fieldSummary", () => {
  it("leads with the field, counts the shots it was logged before, and names the most common answer", () => {
    const shots = [
      shot("2026-11-04", { bleeding: "spotting" }),
      shot("2026-11-11", { bleeding: "spotting" }),
      shot("2026-11-18", { bleeding: "heavy" }),
      shot("2026-11-25", { bleeding: "none" }),
      shot("2026-12-02"),
    ];
    expect(fieldSummary(shots, BLEEDING)).toBe(
      "Spotting or menstrual bleeding logged before 3 of 4 shots, mostly spotting.",
    );
    const cramps = [
      shot("2026-11-04", { cramping: "severe" }),
      shot("2026-11-11", { cramping: "severe" }),
      shot("2026-11-18", { cramping: "mild" }),
    ];
    expect(fieldSummary(cramps, CRAMPING)).toBe(
      "Cramping logged before 3 of 3 shots, mostly severe.",
    );
  });

  it("names no most common answer when two tie", () => {
    const shots = [
      shot("2026-11-04", { cramping: "mild" }),
      shot("2026-11-11", { cramping: "severe" }),
    ];
    expect(fieldSummary(shots, CRAMPING)).toBe("Cramping logged before 2 of 2 shots.");
  });

  it("says plainly when it was never logged, and counts only answered shots", () => {
    const shots = [shot("2026-11-04", { bleeding: "none" }), shot("2026-11-11")];
    expect(fieldSummary(shots, BLEEDING)).toBe("No spotting or menstrual bleeding logged before 1 shot.");
    const two = [shot("2026-11-04", { bleeding: "none" }), shot("2026-11-11", { bleeding: "none" })];
    expect(fieldSummary(two, BLEEDING)).toBe("No spotting or menstrual bleeding logged before any of 2 shots.");
  });

  it("is null when nobody answered it", () => {
    expect(fieldSummary([shot("2026-11-04")], BLEEDING)).toBeNull();
  });

  it("never says 'You logged'", () => {
    const shots = [shot("2026-11-04", { bleeding: "light" })];
    expect(fieldSummary(shots, BLEEDING)).toBe("Spotting or menstrual bleeding logged before 1 of 1 shot, mostly light.");
  });
});
