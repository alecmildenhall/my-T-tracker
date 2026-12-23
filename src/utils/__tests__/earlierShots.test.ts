import { describe, expect, it } from "vitest";
import { planEarlierShots, replanAdded, withPlans } from "../earlierShots";
import { addDaysCivil, daysFromPlanned } from "../schedule";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";

const shot = (id: string, date: string, plannedFor?: string): ShotEntry =>
  plannedFor ? { id, date, plannedFor } : { id, date };
const weekly: Profile = {
  scheduleMode: "grid",
  shotDays: ["wednesday"],
  intervalDays: 7,
};

describe("planEarlierShots", () => {
  it("plans nothing without a schedule", () => {
    const shots = [shot("a", "2026-12-02")];
    expect(planEarlierShots(shots, {}).size).toBe(0);
    expect(planEarlierShots(shots, { ...weekly, scheduleMode: "none" }).size).toBe(0);
    expect(planEarlierShots([], weekly).size).toBe(0);
  });

  it("gives each shot the shot day it was nearest", () => {
    const shots = [
      shot("late", "2026-11-27"), // a Friday
      shot("on", "2026-12-02"),
      shot("early", "2026-12-08"), // a Tuesday
    ];
    expect(Object.fromEntries(planEarlierShots(shots, weekly))).toEqual({
      late: "2026-11-25",
      on: "2026-12-02",
      early: "2026-12-09",
    });
  });

  it("never changes a planned day a shot already has", () => {
    const shots = [shot("a", "2026-11-27", "2026-11-20"), shot("b", "2026-12-02")];
    const plans = planEarlierShots(shots, weekly);
    expect([...plans.keys()]).toEqual(["b"]);
    expect(withPlans(shots, plans)[0]).toEqual(shots[0]);
  });

  it("lines the weeks up with the latest shot, not the first", () => {
    // Every second Wednesday, except that the first gap was three weeks.
    const shots = [
      shot("first", "2026-11-18"),
      shot("next", "2026-12-09"),
      shot("latest", "2026-12-23"),
    ];
    const plans = planEarlierShots(shots, { ...weekly, intervalDays: 14 });
    expect(plans.get("latest")).toBe("2026-12-23");
    expect(plans.get("next")).toBe("2026-12-09");
  });

  it("doesn't line the weeks up with a shot dated in the future", () => {
    const shots = ["2026-11-25", "2026-12-09", "2026-12-23", "2027-01-13"].map((d) => shot(d, d));
    const plans = planEarlierShots(shots, { ...weekly, intervalDays: 14 }, "2026-12-23");
    expect(["2026-11-25", "2026-12-09", "2026-12-23"].map((d) => plans.get(d))).toEqual([
      "2026-11-25", "2026-12-09", "2026-12-23",
    ]);
  });

  it("counts a second shot on one day from the last earlier day", () => {
    const shots: ShotEntry[] = [
      shot("a", "2026-12-01"),
      { ...shot("b1", "2026-12-11"), time: "09:00" },
      { ...shot("b2", "2026-12-11"), time: "21:00" },
      shot("c", "2026-12-21"),
    ];
    const plans = planEarlierShots(shots, { scheduleMode: "rolling", intervalDays: 10 });
    expect(Object.fromEntries(plans)).toEqual({ b1: "2026-12-11", b2: "2026-12-11", c: "2026-12-21" });
  });

  it("counts from the shot before in an every-so-many-days rhythm", () => {
    const shots = [shot("c", "2026-12-23"), shot("a", "2026-12-01"), shot("b", "2026-12-11")];
    const plans = planEarlierShots(shots, { scheduleMode: "rolling", intervalDays: 10 });
    // The first has nothing before it to count from.
    expect(Object.fromEntries(plans)).toEqual({ b: "2026-12-11", c: "2026-12-21" });
  });

  it("reads perfect adherence as on time, whatever the weeks and days", () => {
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
    for (const weeks of [1, 2, 3, 4, 12])
      for (let d = 0; d < 7; d++) {
        const start = addDaysCivil("2026-01-04", d); // a Sunday, plus d
        const shots = Array.from({ length: 6 }, (_, i) =>
          shot(`${i}`, addDaysCivil(start, i * weeks * 7)),
        );
        const profile: Profile = { scheduleMode: "grid", shotDays: [days[d]], intervalDays: weeks * 7 };
        const planned = withPlans(shots, planEarlierShots(shots, profile));
        expect([weeks, d, planned.map(daysFromPlanned)]).toEqual([weeks, d, [0, 0, 0, 0, 0, 0]]);
      }
  });
});

describe("replanAdded", () => {
  it("leaves a planned day edited by hand since, and forgets that shot", () => {
    const shots = [shot("mine", "2026-12-02", "2026-12-02"), shot("edited", "2026-12-09", "2026-12-07")];
    const added = new Map([["mine", "2026-12-02"], ["edited", "2026-12-09"]]);
    const next = replanAdded(shots, added, { ...weekly, shotDays: ["thursday"] });
    expect(next.shots.map((s) => s.plannedFor)).toEqual(["2026-12-03", "2026-12-07"]);
    expect([...next.added]).toEqual([["mine", "2026-12-03"]]);
  });
});
