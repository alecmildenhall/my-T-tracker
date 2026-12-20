import { describe, it, expect } from "vitest";
import type { ShotEntry } from "../../types/shot";
import {
  SITE_MEASURES,
  doseHeadline,
  doseReadout,
  lastShotSiteSentence,
  measureSentence,
  siteHeadline,
  siteOf,
  siteStats,
  sitesUsed,
} from "../trendsSites";

const TODAY = "2026-12-17";
let n = 0;
const shot = (date: string, over: Partial<ShotEntry> = {}): ShotEntry => ({
  id: `s${n++}`,
  date,
  ...over,
});
const at = (date: string, position: string, site: string, over: Partial<ShotEntry> = {}) =>
  shot(date, { injectionSitePosition: position, injectionSite: site, ...over });

describe("siteOf", () => {
  it("joins position and site as typed, and groups case and spacing", () => {
    expect(siteOf(at("2026-12-01", "left", "glute"))).toEqual({
      key: "left glute",
      label: "left glute",
    });
    expect(siteOf(at("2026-12-01", "Left ", " Glute"))!.key).toBe("left glute");
    expect(siteOf(shot("2026-12-01", { injectionSite: "thigh" }))!.label).toBe("thigh");
  });

  it("has no site when only a position was given", () => {
    // "left" alone is not a place on the body to compare.
    expect(siteOf(shot("2026-12-01", { injectionSitePosition: "left" }))).toBeNull();
    expect(siteOf(shot("2026-12-01"))).toBeNull();
  });
});

describe("sitesUsed", () => {
  it("lists each site once in a fixed alphabetical order, shown as most recently typed", () => {
    const shots = [
      at("2026-11-01", "right", "glute"),
      at("2026-11-08", "left", "thigh"),
      at("2026-11-15", "Left", "Glute"),
      at("2026-11-22", "left", "glute"),
    ];
    expect(sitesUsed(shots).map((s) => s.label)).toEqual([
      "left glute",
      "left thigh",
      "right glute",
    ]);
  });
});

describe("the last shot site, on Home", () => {
  const four = [
    at("2026-11-18", "left", "glute"),
    at("2026-11-25", "right", "glute"),
    at("2026-12-02", "left", "thigh"),
    at("2026-12-09", "right", "thigh"),
  ];

  it("names the site of the most recent shot", () => {
    expect(lastShotSiteSentence(four)).toBe("Your last shot was in your right thigh.");
  });

  it("reads the most recent shot by date and time, not by the order logged", () => {
    const backdated = [four[3], four[0]]; // the Nov 18 shot was logged last
    expect(lastShotSiteSentence(backdated)).toBe("Your last shot was in your right thigh.");
    const sameDay = [
      at("2026-12-09", "left", "arm", { time: "20:00" }),
      at("2026-12-09", "right", "arm", { time: "08:00" }),
    ];
    expect(lastShotSiteSentence(sameDay)).toBe("Your last shot was in your left arm.");
  });

  it("says nothing when the most recent shot has no site, even if an older one does", () => {
    // Not "the last site you used": only the last shot.
    expect(lastShotSiteSentence([...four, shot("2026-12-16")])).toBeNull();
    expect(
      lastShotSiteSentence([...four, shot("2026-12-16", { injectionSitePosition: "left" })]),
    ).toBeNull();
    expect(lastShotSiteSentence([])).toBeNull();
  });
});

describe("pain, lumps and soreness by site", () => {
  const shots = [
    at("2026-11-04", "right", "glute", { pain: "severe", afterSoreness: "week-plus", afterLump: false }),
    at("2026-11-11", "left", "glute", { pain: "mild", afterSoreness: "none", afterLump: true }),
    at("2026-11-18", "right", "glute", { pain: "moderate", afterSoreness: "several-days", afterLump: false }),
    at("2026-11-25", "left", "glute", { pain: "none", afterSoreness: "day-or-two", afterLump: true }),
    at("2026-12-02", "right", "glute", { pain: "none" }),
  ];

  it("counts each measure against the shots that answered it", () => {
    const [pain, lump, sore] = SITE_MEASURES;
    expect(siteStats(shots, "right glute", pain)).toEqual({ yes: 2, total: 3 });
    expect(siteStats(shots, "right glute", lump)).toEqual({ yes: 0, total: 2 });
    expect(siteStats(shots, "left glute", lump)).toEqual({ yes: 2, total: 2 });
    expect(siteStats(shots, "left glute", sore)).toEqual({ yes: 0, total: 2 });
    // "Several days" counts as well as "a week or more"; "a day or two" doesn't.
    expect(siteStats(shots, "right glute", sore)).toEqual({ yes: 2, total: 2 });
  });

  it("only counts moderate or severe pain, and soreness of several days or more", () => {
    expect(SITE_MEASURES.map((m) => m.label)).toEqual([
      "Moderate/severe pain",
      "Lump",
      "Sore for days",
    ]);
  });

  it("names the site with the most of each, grouped into one sentence per site", () => {
    expect(siteHeadline(shots)).toBe(
      "Your right glute had the most pain and soreness. Your left glute had the most lumps.",
    );
  });

  it("names nothing for a tie, and says so when nothing stands out", () => {
    const tied = [
      at("2026-11-04", "right", "glute", { afterLump: true }),
      at("2026-11-11", "left", "glute", { afterLump: true }),
    ];
    expect(siteHeadline(tied)).toBe("No shot site stood out.");
    const calm = [
      at("2026-11-04", "right", "glute", { pain: "none" }),
      at("2026-11-11", "left", "glute", { pain: "mild" }),
    ];
    expect(siteHeadline(calm)).toBe("No shot site stood out.");
  });

  it("falls back to plain counts when there is only one site to compare", () => {
    const one = [
      at("2026-11-04", "right", "glute", { pain: "severe", afterLump: true }),
      at("2026-11-11", "right", "glute", { pain: "none", afterLump: false }),
    ];
    expect(siteHeadline(one)).toBe(
      "1 of 2 shots had moderate or severe pain. 1 of 2 shots left a lump.",
    );
  });

  it("words each measure as a count sentence", () => {
    const [pain, lump, sore] = SITE_MEASURES;
    expect(measureSentence(pain, 2, 5)).toBe("2 of 5 shots had moderate or severe pain.");
    expect(measureSentence(lump, 0, 1)).toBe("0 of 1 shot left a lump.");
    expect(measureSentence(sore, 3, 4)).toBe("3 of 4 shots were sore for days.");
    expect(measureSentence(sore, 1, 1)).toBe("1 of 1 shot was sore for days.");
  });
});

describe("dose", () => {
  it("states the current dose", () => {
    expect(doseHeadline([shot("2026-12-01", { doseMg: 50 })], TODAY)).toBe(
      "Your current dose is 50 mg.",
    );
  });

  it("names the most recent change, skipping shots with no dose", () => {
    const shots = [
      shot("2026-10-01", { doseMg: 40 }),
      shot("2026-10-08", { doseMg: 50 }),
      shot("2026-10-15"),
      shot("2026-11-01", { doseMg: 50 }),
      shot("2026-11-08", { doseMg: 60 }),
      shot("2026-11-15", { doseMg: 60 }),
    ];
    expect(doseHeadline(shots, TODAY)).toBe(
      "Your current dose is 60 mg, changed from 50 mg on Nov 8.",
    );
  });

  it("keeps a zero dose, which is a real value", () => {
    expect(doseHeadline([shot("2026-12-01", { doseMg: 0 })], TODAY)).toBe(
      "Your current dose is 0 mg.",
    );
  });

  it("has no headline when no dose was entered", () => {
    expect(doseHeadline([shot("2026-12-01")], TODAY)).toBeNull();
  });

  it("reads a scrubbed shot, including one with no dose", () => {
    expect(doseReadout(shot("2026-12-09", { doseMg: 50 }), TODAY)).toBe("Dec 9: 50 mg.");
    expect(doseReadout(shot("2026-12-09"), TODAY)).toBe("Dec 9: no dose entered.");
  });
});
