import { describe, it, expect } from "vitest";
import type { ShotEntry } from "../../types/shot";
import { doseGroup, timingGroup } from "../trendsGroup";
import { timingCallout } from "../trendsFields";
import { timingPoints } from "../trends";
import { formatDateForDisplay, formatTimeForDisplay } from "../datetime";

const TODAY = "2026-12-17";
const DAY = "2026-12-09";
const day = formatDateForDisplay(DAY, TODAY);
const am = formatTimeForDisplay("09:00");
const pm = formatTimeForDisplay("21:00");

let n = 0;
const shot = (extra: Partial<ShotEntry> = {}): ShotEntry => ({
  id: `s${++n}`,
  date: DAY,
  plannedFor: DAY,
  ...extra,
});

describe("doseGroup", () => {
  it("says the dose once, then lists each shot by its time", () => {
    const g = doseGroup([shot({ time: "09:00", doseMg: 25 }), shot({ time: "21:00", doseMg: 25 })], TODAY);
    expect(g).toEqual({ title: `${day}: 2 shots, 25\u00a0mg each.`, labels: [am, pm] });
  });

  it("counts 0 mg as a dose, and says when none was entered", () => {
    expect(doseGroup([shot({ doseMg: 0 }), shot({ doseMg: 0 })], TODAY).title).toBe(
      `${day}: 2 shots, 0\u00a0mg each.`,
    );
    expect(doseGroup([shot(), shot()], TODAY).title).toBe(`${day}: 2 shots, no dose entered.`);
  });

  it("numbers the shots a time can't tell apart", () => {
    const labels = (...times: (string | undefined)[]) =>
      doseGroup(times.map((time) => shot({ time })), TODAY).labels;
    expect(labels(undefined, undefined)).toEqual(["First shot", "Second shot"]);
    expect(labels(undefined, "21:00")).toEqual(["First shot", pm]);
    expect(labels("09:00", "09:00")).toEqual(["First shot", "Second shot"]);
    expect(labels(...Array(5).fill(undefined))[4]).toBe("Shot 5");
  });
});

describe("timingGroup", () => {
  it("says each shot's own mood and energy, never one line for both", () => {
    const g = timingGroup(
      timingPoints([shot({ time: "09:00", offDays: "right-before" }), shot({ time: "21:00" })]),
      TODAY,
    );
    expect(g).toEqual({
      title: `${day}: 2 shots, taken on the planned day.`,
      labels: [
        `${am}: mood or energy felt off before it`,
        `${pm}: mood and energy weren't answered`,
      ],
    });
  });

  it("uses the same words as the callout for a day with one shot", () => {
    for (const offDays of ["none", "right-before", undefined] as const) {
      const points = timingPoints([shot({ offDays }), shot({ offDays })]);
      const mood = timingGroup(points, TODAY).labels[0].replace("First shot: ", "");
      expect(timingCallout(points[0], TODAY).toLowerCase()).toContain(`. ${mood}.`);
    }
  });
});
