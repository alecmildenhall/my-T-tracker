import { describe, it, expect } from "vitest";
import type { ShotEntry } from "../../types/shot";
import {
  SITE_MEASURES,
  doseHeadline,
  doseReadout,
  lastShotSentence,
  measureSentence,
  siteHeadline,
  siteOf,
  siteReadout,
  siteStats,
  sitePlaces,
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

describe("sitePlaces", () => {
  const sides = (shots: ShotEntry[]) =>
    sitePlaces(shots).map((p) => [p.name, p.sites.map((s) => s.side)]);

  it("groups the sides under the place they belong to, both in a fixed order", () => {
    expect(
      sides([
        at("2026-11-01", "right", "thigh"),
        at("2026-11-08", "Right", "Stomach"),
        at("2026-11-15", "left", "stomach"),
      ]),
    ).toEqual([
      ["stomach", ["left", "Right"]], // as most recently typed
      ["thigh", ["right"]],
    ]);
  });

  it("gives shots with no position their own column, last, where others have one", () => {
    const places = sitePlaces([
      shot("2026-11-01", { injectionSite: "stomach" }),
      at("2026-11-08", "right", "stomach"),
      shot("2026-11-15", { injectionSite: "thigh" }),
    ]);
    expect(places.map((p) => p.sites.map((s) => [s.side, s.noPosition]))).toEqual([
      [["right", false], ["", true]],
      // Nowhere to compare it with, so it is simply the thigh.
      [["", false]],
    ]);
  });

  it("keeps a side typed into the site field with the place it names", () => {
    // Same words, so the same column; the shot that split them says which is which.
    expect(
      sides([
        at("2026-11-01", "left", "thigh"),
        shot("2026-11-08", { injectionSite: "left thigh" }),
      ]),
    ).toEqual([["thigh", ["left"]]]);
  });
});

describe("the last shot site, on Home", () => {
  const four = [
    at("2026-11-18", "left", "glute"),
    at("2026-11-25", "right", "glute"),
    at("2026-12-02", "left", "thigh"),
    at("2026-12-09", "right", "thigh"),
  ];

  it("names the date and site of the most recent shot, without this year's year", () => {
    expect(lastShotSentence(four, TODAY)).toBe(
      "Your last shot was on Dec 9, in your right thigh.",
    );
  });

  it("shows the year when the last shot was in another year", () => {
    expect(lastShotSentence([at("2025-12-30", "left", "arm")], TODAY)).toBe(
      "Your last shot was on Dec 30, 2025, in your left arm.",
    );
  });

  it("reads the most recent shot by date and time, not by the order logged", () => {
    const backdated = [four[3], four[0]]; // the Nov 18 shot was logged last
    expect(lastShotSentence(backdated, TODAY)).toBe(
      "Your last shot was on Dec 9, in your right thigh.",
    );
    const sameDay = [
      at("2026-12-09", "left", "arm", { time: "20:00" }),
      at("2026-12-09", "right", "arm", { time: "08:00" }),
    ];
    expect(lastShotSentence(sameDay, TODAY)).toBe(
      "Your last shot was on Dec 9, in your left arm.",
    );
  });

  it("gives only the date when the most recent shot has no site, even if an older one does", () => {
    // Not "the last site you used": only the last shot.
    expect(lastShotSentence([...four, shot("2026-12-16")], TODAY)).toBe(
      "Your last shot was on Dec 16.",
    );
    expect(
      lastShotSentence([...four, shot("2026-12-16", { injectionSitePosition: "left" })], TODAY),
    ).toBe("Your last shot was on Dec 16.");
  });

  it("says nothing with no shots", () => {
    expect(lastShotSentence([], TODAY)).toBeNull();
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
    const [pain, , lump, sore] = SITE_MEASURES;
    expect(siteStats(shots, "right glute", pain)).toEqual({ yes: 2, total: 3 });
    expect(siteStats(shots, "right glute", lump)).toEqual({ yes: 0, total: 2 });
    expect(siteStats(shots, "left glute", lump)).toEqual({ yes: 2, total: 2 });
    expect(siteStats(shots, "left glute", sore)).toEqual({ yes: 0, total: 2 });
    // "Several days" counts as well as "a week or more"; "a day or two" doesn't.
    expect(siteStats(shots, "right glute", sore)).toEqual({ yes: 2, total: 2 });
  });

  it("counts more than a drop, not a drop, as bleeding", () => {
    const bled = SITE_MEASURES[1];
    const thigh = (siteBleed: unknown) =>
      at("2026-11-04", "left", "thigh", { siteBleed } as Partial<ShotEntry>);
    const some = ["none", "drop", "more", undefined, "gushing"].map(thigh);
    // Not answered, and an answer this build can't read, are left out.
    expect(siteStats(some, "left thigh", bled)).toEqual({ yes: 1, total: 3 });
  });

  it("only counts moderate or severe pain, and soreness of several days or more", () => {
    expect(SITE_MEASURES.map((m) => m.label)).toEqual([
      "Moderate/severe pain",
      "Bled more than a drop",
      "Lump",
      "Sore for days",
    ]);
  });

  it("leads with the measure, in a fixed order, naming measures that share a site together", () => {
    expect(siteHeadline(shots)).toBe(
      "Pain and soreness were most common in your right glute, and lumps in your left glute.",
    );
  });

  it("names a different site for each measure", () => {
    const apart = [
      at("2026-11-04", "left", "glute", { pain: "severe", afterLump: false, afterSoreness: "none" }),
      at("2026-11-11", "right", "glute", { pain: "none", afterLump: true, afterSoreness: "none" }),
      at("2026-11-18", "left", "thigh", { pain: "none", afterLump: false, afterSoreness: "week-plus" }),
    ];
    expect(siteHeadline(apart)).toBe(
      "Pain was most common in your left glute, lumps in your right glute, and soreness in your left thigh.",
    );
  });

  it("keeps pain first even when it is the measure on its own", () => {
    const two = [
      at("2026-11-04", "right", "thigh", { pain: "severe", afterLump: false, afterSoreness: "none" }),
      at("2026-11-11", "left", "thigh", { pain: "none", afterLump: true, afterSoreness: "week-plus" }),
    ];
    expect(siteHeadline(two)).toBe(
      "Pain was most common in your right thigh, and lumps and soreness in your left thigh.",
    );
  });

  it("names all three in one clause when one site has the most of each", () => {
    const same = [
      at("2026-11-04", "left", "thigh", { pain: "severe", afterLump: true, afterSoreness: "week-plus" }),
      at("2026-11-11", "right", "thigh", { pain: "none", afterLump: false, afterSoreness: "none" }),
    ];
    expect(siteHeadline(same)).toBe("Pain, lumps and soreness were most common in your left thigh.");
  });

  it("says lumps were, but pain and soreness was, when each leads on its own", () => {
    const led = (left: Partial<ShotEntry>, right: Partial<ShotEntry>) =>
      siteHeadline([
        at("2026-11-04", "left", "thigh", left),
        at("2026-11-11", "right", "thigh", right),
      ]);
    expect(led({ afterLump: true }, { afterLump: false })).toBe(
      "Lumps were most common in your left thigh.",
    );
    expect(led({ pain: "severe" }, { pain: "none" })).toBe(
      "Pain was most common in your left thigh.",
    );
    expect(led({ afterSoreness: "week-plus" }, { afterSoreness: "none" })).toBe(
      "Soreness was most common in your left thigh.",
    );
    expect(
      led(
        { afterLump: true, afterSoreness: "none" },
        { afterLump: false, afterSoreness: "week-plus" },
      ),
    ).toBe("Lumps were most common in your left thigh, and soreness in your right thigh.");
  });

  it("names shots with no position when they stand out from ones that have one", () => {
    const pain = { pain: "severe" as const };
    const bare = { injectionSite: "stomach" };
    expect(
      siteHeadline([
        shot("2026-11-01", { ...bare, ...pain, afterLump: false }),
        at("2026-11-08", "left", "stomach", { pain: "none", afterLump: true }),
      ]),
    ).toBe("Pain was most common in stomach shots with no position, and lumps in your left stomach.");
    // With no other stomach shots, there is only one stomach to mean.
    expect(
      siteHeadline([
        shot("2026-11-01", { ...bare, ...pain }),
        at("2026-11-08", "left", "thigh", { pain: "none" }),
      ]),
    ).toBe("Pain was most common in your stomach.");
  });

  it("names nothing for a tie, and says so when nothing stands out", () => {
    const tied = [
      at("2026-11-04", "right", "glute", { afterLump: true }),
      at("2026-11-11", "left", "glute", { afterLump: true }),
    ];
    expect(siteHeadline(tied)).toBe("No shot site stood out for lumps.");
    const calm = [
      at("2026-11-04", "right", "glute", { pain: "none" }),
      at("2026-11-11", "left", "glute", { pain: "mild" }),
    ];
    expect(siteHeadline(calm)).toBe("No shot site stood out for pain.");
  });

  it("speaks only for the chart it sits above", () => {
    // Pain and bleeding are one chart, lumps and soreness the other.
    const [pain, bled, lump, sore] = SITE_MEASURES;
    const two = [
      at("2026-11-04", "left", "thigh", { pain: "severe", siteBleed: "none", afterLump: false, afterSoreness: "none" }),
      at("2026-11-11", "right", "thigh", { pain: "none", siteBleed: "more", afterLump: false, afterSoreness: "none" }),
    ];
    expect(siteHeadline(two, [pain, bled])).toBe(
      "Pain was most common in your left thigh, and bleeding more than a drop in your right thigh.",
    );
    expect(siteHeadline(two, [lump, sore])).toBe("No shot site stood out for lumps or soreness.");
  });

  // Only that much is counted, so a shot site that always bleeds a drop is not
  // the one named (Alec, 2026-12-25).
  it("says how much bleeding the headline is about", () => {
    const [pain, bled] = SITE_MEASURES;
    const drops = ["04", "11", "18"].map((d) => at(`2026-11-${d}`, "left", "glute", { siteBleed: "drop" }));
    const once = at("2026-11-07", "right", "glute", { siteBleed: "more", pain: "severe" });
    expect(siteHeadline([...drops, { ...once, pain: undefined }], [pain, bled])).toBe(
      "Bleeding more than a drop was most common in your right glute.",
    );
    const painless: ShotEntry[] = drops.map((s) => ({ ...s, pain: "none" as const }));
    expect(siteHeadline([...painless, once], [pain, bled])).toBe(
      "Pain and bleeding more than a drop were most common in your right glute.",
    );
    expect(
      siteHeadline(painless.concat(at("2026-11-07", "right", "glute", { siteBleed: "none", pain: "none" })), [pain, bled]),
    ).toBe("No shot site stood out for pain or bleeding more than a drop.");
  });

  // Shots from before a question existed never answered it, so the first answer
  // would otherwise make its shot site the "most common" of one.
  it("compares only shot sites with an answer, and gives a lone one its counts", () => {
    const [pain, bled] = SITE_MEASURES;
    const old = [
      at("2026-11-04", "left", "glute", { pain: "severe" }),
      at("2026-11-11", "right", "glute", { pain: "none" }),
    ];
    const now = at("2026-11-18", "right", "glute", { pain: "none", siteBleed: "more" });
    expect(siteHeadline([...old, now], [pain, bled])).toBe(
      "Pain was most common in your left glute. 1 of 1 shot in your right glute bled more than a drop.",
    );
    expect(siteHeadline([...old, { ...now, pain: undefined, siteBleed: "none" }], [bled])).toBe(
      "No shots in your right glute bled more than a drop.",
    );
    // A tie or nothing to report among the rest still says so.
    expect(siteHeadline([{ ...old[0], pain: "none" }, old[1], now], [pain, bled])).toBe(
      "No shot site stood out for pain. 1 of 1 shot in your right glute bled more than a drop.",
    );
    const bare = shot("2026-11-19", { injectionSite: "glute", siteBleed: "more" });
    expect(siteHeadline([...old, bare], [bled])).toBe(
      "1 of 1 glute shot with no position bled more than a drop.",
    );
    expect(siteHeadline([...old, { ...bare, siteBleed: "none" }], [bled])).toBe(
      "No glute shots with no position bled more than a drop.",
    );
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

  it("colors each measure with its own hue, none borrowed from another chart's meaning", () => {
    // Each is a theme token, so light and dark mode get their own validated
    // steps (dataviz validator, all pairs, on each theme's card). The values
    // and their contrast are pinned in themeTokens.test.ts.
    expect(SITE_MEASURES.map((m) => m.colour)).toEqual([
      "var(--site-pain)",
      "var(--site-bled)",
      "var(--site-lump)",
      "var(--site-sore)",
    ]);
    // Orange means "felt off", blue "felt fine", teal is cramping, and
    // brown is the opt-in bleeding: never reused.
    for (const taken of ["var(--felt-off)", "var(--chart-fine)", "var(--cramping-bar)", "var(--bleeding-bar)"]) {
      expect(SITE_MEASURES.map((m) => m.colour)).not.toContain(taken);
    }
  });

  it("words each measure as a count sentence", () => {
    const [pain, bled, lump, sore] = SITE_MEASURES;
    expect(measureSentence(bled, 2, 5)).toBe("2 of 5 shots bled more than a drop.");
    expect(measureSentence(bled, 0, 5)).toBe("No shots bled more than a drop.");
    expect(measureSentence(pain, 2, 5)).toBe("2 of 5 shots had moderate or severe pain.");
    // Zero is words, whatever the total: "0 of 1 shot" was hard to read (Alec).
    expect(measureSentence(pain, 0, 1)).toBe("No shots had moderate or severe pain.");
    expect(measureSentence(lump, 0, 5)).toBe("No shots left a lump.");
    expect(measureSentence(sore, 0, 1)).toBe("No shots were sore for days.");
    expect(measureSentence(sore, 3, 4)).toBe("3 of 4 shots were sore for days.");
    expect(measureSentence(sore, 1, 1)).toBe("1 of 1 shot was sore for days.");
  });
});

describe("dose", () => {
  it("states the current dose", () => {
    expect(doseHeadline([shot("2026-12-01", { doseMg: 50 })], TODAY)).toBe(
      "Dose has stayed at 50\u00a0mg.",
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
      "Dose changed from 50\u00a0mg to 60\u00a0mg on Nov 8.",
    );
  });

  it("keeps a zero dose, which is a real value", () => {
    expect(doseHeadline([shot("2026-12-01", { doseMg: 0 })], TODAY)).toBe(
      "Dose has stayed at 0\u00a0mg.",
    );
  });

  it("has no headline when no dose was entered", () => {
    expect(doseHeadline([shot("2026-12-01")], TODAY)).toBeNull();
  });

  it("reads a scrubbed shot, including one with no dose", () => {
    // A non-breaking space keeps "50 mg" together when the callout wraps.
    expect(doseReadout(shot("2026-12-09", { doseMg: 50 }), TODAY)).toBe("Dec 9: dose was 50\u00a0mg.");
    expect(doseReadout(shot("2026-12-09"), TODAY)).toBe("Dec 9: no dose entered.");
  });
});

describe("siteReadout", () => {
  const settled = { afterSoreness: "none", afterLump: false } as const;
  const read = (shots: ShotEntry[], key: string, ids = ["pain", "lump", "sore"]) => {
    const site = sitePlaces(shots)
      .flatMap((p) => p.sites)
      .find((s) => s.key === key)!;
    return siteReadout(shots, site, SITE_MEASURES.filter((m) => ids.includes(m.id)));
  };
  // Alec's two shots (2026-12-25): the answers given on the second shot's form
  // are about the first.
  const two = [
    at("2026-12-17", "right", "stomach", { pain: "mild", ...settled }),
    at("2026-12-24", "left", "stomach", { pain: "mild" }),
  ];

  it("leaves out lumps and soreness for the latest shot, which can't have them yet", () => {
    expect(read(two, "left stomach")).toBe(
      "Left stomach: no shots had moderate or severe pain.",
    );
    expect(read(two, "right stomach")).toBe(
      "Right stomach: no shots had moderate or severe pain, left a lump or were sore for days.",
    );
  });

  it("says there are no answers yet when that leaves nothing", () => {
    expect(read(two, "left stomach", ["lump", "sore"])).toBe("Left stomach: no answers yet.");
  });

  it("still says not answered when a later shot's form did ask", () => {
    const shots = [
      at("2026-12-03", "left", "stomach", { pain: "mild" }),
      at("2026-12-10", "right", "stomach", { pain: "mild", ...settled }),
      at("2026-12-17", "left", "stomach"),
    ];
    expect(read(shots, "left stomach")).toBe(
      "Left stomach: no shots had moderate or severe pain. No answer for lumps or soreness.",
    );
  });

  it("says not answered for pain on the latest shot, since its own form asked", () => {
    const shots = [two[0], at("2026-12-24", "left", "stomach")];
    expect(read(shots, "left stomach", ["pain"])).toBe(
      "Left stomach: no answer for pain.",
    );
  });

  it("leaves them out for a shot with another the same day, which no form asks about", () => {
    const shots = [
      at("2026-12-10", "right", "thigh", { pain: "mild", ...settled }),
      at("2026-12-17", "left", "stomach", { pain: "mild", time: "09:00" }),
      at("2026-12-17", "right", "stomach", { pain: "mild", time: "21:00" }),
    ];
    expect(read(shots, "left stomach")).toBe("Left stomach: no shots had moderate or severe pain.");
    expect(read(shots, "right stomach")).toBe("Right stomach: no shots had moderate or severe pain.");
  });

  it("leaves them out when the next shot came a day or two later, too soon to be asked", () => {
    const logged = (next: string) => [
      at("2026-12-10", "right", "thigh", { pain: "mild", ...settled }),
      at("2026-12-17", "left", "stomach", { pain: "mild" }),
      at(next, "right", "stomach", { pain: "mild" }),
    ];
    expect(read(logged("2026-12-19"), "left stomach", ["lump"])).toBe("Left stomach: no answers yet.");
    expect(read(logged("2026-12-20"), "left stomach", ["lump"])).toBe("Left stomach: no answer for lumps.");
  });

  it("gives each count its own sentence, and what no shot had last", () => {
    const shots = [
      at("2026-12-03", "left", "stomach", { pain: "severe", siteBleed: "none", ...settled }),
      at("2026-12-10", "left", "stomach", { pain: "mild", siteBleed: "more", ...settled }),
      at("2026-12-17", "left", "stomach", { pain: "severe", siteBleed: "none", afterLump: false, afterSoreness: "week-plus" }),
      at("2026-12-24", "right", "stomach", { pain: "mild" }),
    ];
    expect(read(shots, "left stomach", ["pain", "bled", "lump", "sore"])).toBe(
      "Left stomach: 2 of 3 shots had moderate or severe pain. 1 of 3 bled more than a drop. 1 of 3 were sore for days. No shots left a lump.",
    );
  });

  it("joins two answers with and only when they are about the same shots", () => {
    const pair = (a: Partial<ShotEntry>, b: Partial<ShotEntry>) => [
      at("2026-12-03", "left", "stomach", a),
      at("2026-12-10", "left", "stomach", b),
    ];
    const ids = ["pain", "bled"];
    expect(
      read(pair({ pain: "severe", siteBleed: "more" }, { pain: "none", siteBleed: "none" }), "left stomach", ids),
    ).toBe("Left stomach: 1 of 2 shots had moderate or severe pain and bled more than a drop.");
    // One shot each: "and" would claim a single shot did both.
    expect(
      read(pair({ pain: "severe", siteBleed: "none" }, { pain: "none", siteBleed: "more" }), "left stomach", ids),
    ).toBe("Left stomach: 1 of 2 shots had moderate or severe pain. 1 of 2 bled more than a drop.");
  });

  it("finds the next shot even when it has no shot site", () => {
    const shots = [
      two[0],
      at("2026-12-17", "left", "stomach", { pain: "mild" }),
      shot("2026-12-24"),
    ];
    expect(read(shots, "left stomach", ["lump"])).toBe("Left stomach: no answer for lumps.");
  });
});
