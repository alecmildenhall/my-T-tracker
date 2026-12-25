import { describe, it, expect } from "vitest";
import {
  filterShots,
  searchShotText,
  sortShots,
  takeRecent,
  paginate,
  queryShots,
} from "../shotQuery";
import { toCivilDate, type CivilDate } from "../civilDate";
import type { ShotEntry } from "../../types/shot";

const cd = (s: string): CivilDate => toCivilDate(s)!;

let seq = 0;
const shot = (over: Partial<ShotEntry> = {}): ShotEntry => ({
  id: `id-${seq++}`,
  date: "2026-07-14",
  ...over,
});

describe("filterShots", () => {
  it("returns every shot when the filter is empty or absent", () => {
    const shots = [shot(), shot(), shot()];
    expect(filterShots(shots)).toHaveLength(3);
    expect(filterShots(shots, {})).toHaveLength(3);
  });

  it("treats a blank facet value as no constraint (like the 'Any' UI option)", () => {
    const shots = [
      shot({ date: "2026-07-01", injectionSite: "thigh" }),
      shot({ date: "2026-07-20", injectionSite: "glute" }),
    ];
    // "" is how a filter <select>'s "Any" option is conventionally bound — it
    // must NOT collapse the list the way a real constraint would.
    expect(
      filterShots(shots, {
        dateFrom: "" as unknown as CivilDate,
        dateTo: "" as unknown as CivilDate,
        site: "",
        position: "  ",
        ester: "",
      })
    ).toHaveLength(2);
  });

  it("keeps shots within an inclusive date range", () => {
    const shots = [
      shot({ date: "2026-07-01" }),
      shot({ date: "2026-07-15" }),
      shot({ date: "2026-07-31" }),
    ];
    const out = filterShots(shots, { dateFrom: cd("2026-07-15"), dateTo: cd("2026-07-31") });
    expect(out.map((s) => s.date)).toEqual(["2026-07-15", "2026-07-31"]);
  });

  it("applies each date bound independently", () => {
    const shots = [shot({ date: "2026-06-30" }), shot({ date: "2026-07-15" })];
    expect(filterShots(shots, { dateFrom: cd("2026-07-01") }).map((s) => s.date)).toEqual([
      "2026-07-15",
    ]);
    expect(filterShots(shots, { dateTo: cd("2026-07-01") }).map((s) => s.date)).toEqual([
      "2026-06-30",
    ]);
  });

  it("matches site/position/ester case-insensitively and trims", () => {
    const s = shot({
      injectionSite: "Thigh",
      injectionSitePosition: "Left",
      testosteroneEster: "Cypionate",
    });
    const shots = [s, shot({ injectionSite: "glute" })];
    expect(filterShots(shots, { site: "  thigh " })).toEqual([s]);
    expect(filterShots(shots, { position: "LEFT" })).toEqual([s]);
    expect(filterShots(shots, { ester: "cypionate" })).toEqual([s]);
  });

  it("excludes shots missing the facet being filtered", () => {
    const withSite = shot({ injectionSite: "thigh" });
    const noSite = shot({ injectionSite: undefined });
    expect(filterShots([withSite, noSite], { site: "thigh" })).toEqual([withSite]);
  });

  it("matches one pain level exactly", () => {
    const shots = [
      shot({ pain: "none" }),
      shot({ pain: "mild" }),
      shot({ pain: "severe" }),
      shot({ pain: undefined }),
    ];
    expect(filterShots(shots, { pain: "mild" }).map((s) => s.pain)).toEqual([
      "mild",
    ]);
    // "None" is a real answer and filters like any other — it is not a synonym
    // for "no pain recorded".
    expect(filterShots(shots, { pain: "none" }).map((s) => s.pain)).toEqual([
      "none",
    ]);
  });

  it("never matches a shot with no pain recorded", () => {
    // The distinction the form's Clear control exists to preserve: undefined
    // means nobody answered, which is not an answer of "none".
    const shots = [shot({ pain: "none" }), shot({ pain: undefined })];
    expect(filterShots(shots, { pain: "none" })).toHaveLength(1);
    expect(filterShots(shots, { pain: "severe" })).toHaveLength(0);
  });

  it("matches one soreness duration exactly", () => {
    const shots = [
      shot({ id: "a", afterSoreness: "week-plus" }),
      shot({ id: "b", afterSoreness: "day-or-two" }),
    ];

    expect(
      filterShots(shots, { afterSoreness: "week-plus" }).map((s) => s.id),
    ).toEqual(["a"]);
  });

  it("never matches a shot nobody was asked about", () => {
    // Only shots whose successor was logged carry an answer. "Not recorded" is
    // not "not sore", so filtering to a value must exclude the unanswered.
    const shots = [shot({ id: "asked", afterSoreness: "none" }), shot({ id: "never" })];

    expect(
      filterShots(shots, { afterSoreness: "none" }).map((s) => s.id),
    ).toEqual(["asked"]);
  });

  it("treats 'no lump' as an answer, not as an absence", () => {
    // The first boolean facet here. A truthiness test would collapse `false`
    // into "facet off" and silently return every shot.
    const shots = [
      shot({ id: "lump", afterLump: true }),
      shot({ id: "clear", afterLump: false }),
      shot({ id: "unasked" }),
    ];

    expect(filterShots(shots, { afterLump: false }).map((s) => s.id)).toEqual([
      "clear",
    ]);
    expect(filterShots(shots, { afterLump: true }).map((s) => s.id)).toEqual([
      "lump",
    ]);
  });

  it("treats an absent lump facet as no constraint", () => {
    const shots = [
      shot({ id: "lump", afterLump: true }),
      shot({ id: "clear", afterLump: false }),
      shot({ id: "unasked" }),
    ];

    expect(filterShots(shots, {}).map((s) => s.id)).toEqual([
      "lump",
      "clear",
      "unasked",
    ]);
  });

  it("matches shot site bleeding exactly, and never a shot that didn't answer", () => {
    const shots = [
      shot({ siteBleed: "none" }),
      shot({ siteBleed: "more" }),
      shot({ siteBleed: undefined }),
    ];
    expect(filterShots(shots, { siteBleed: "none" }).map((s) => s.siteBleed)).toEqual(["none"]);
    expect(filterShots(shots, { siteBleed: "drop" })).toHaveLength(0);
    expect(filterShots(shots, {})).toHaveLength(3);
  });

  it("treats an absent pain facet as no constraint", () => {
    // This replaces a pair of tests about NaN bounds. The old facet was a
    // min/max pair bound to Number(input), which went NaN on a blank field —
    // and every comparison against NaN is false, so the facet silently passed
    // every shot instead of switching off. An enum cannot go NaN, so the hazard
    // left with the numbers; what still has to hold is that "unset" means "all".
    const shots = [
      shot({ pain: "mild" }),
      shot({ pain: "severe" }),
      shot({ pain: undefined }),
    ];
    expect(filterShots(shots, {})).toHaveLength(3);
    expect(filterShots(shots, { pain: undefined })).toHaveLength(3);
  });

  it("ANDs across facets", () => {
    const match = shot({ date: "2026-07-10", injectionSite: "thigh", pain: "mild" });
    const wrongSite = shot({ date: "2026-07-10", injectionSite: "glute", pain: "mild" });
    const out = filterShots([match, wrongSite], {
      dateFrom: cd("2026-07-01"),
      site: "thigh",
      pain: "mild",
    });
    expect(out).toEqual([match]);
  });
});

describe("searchShotText", () => {
  it("returns all shots for a blank query", () => {
    const shots = [shot({ notes: "sore" }), shot()];
    expect(searchShotText(shots, "")).toHaveLength(2);
    expect(searchShotText(shots, "   ")).toHaveLength(2);
  });

  it("matches notes case-insensitively as a substring", () => {
    const inNotes = shot({ notes: "A bit Sore afterward" });
    const other = shot({ notes: "fine" });
    expect(searchShotText([inNotes, other], "sore")).toEqual([inNotes]);
  });

  it("does not search the off-days pattern — that is a facet, not free text", () => {
    // Search used to cover mood as well, back when mood was free text. It is
    // now one of four fixed values, and substring-matching a closed set is not
    // searching, it is a worse version of the filter beside it: typing "here"
    // would silently match "Here and there" while "not really" would not match
    // the same shot's "none". The facet answers it exactly.
    const shots = [
      shot({ offDays: "here-and-there" }),
      shot({ offDays: "most-of-the-time" }),
    ];
    expect(searchShotText(shots, "here")).toEqual([]);
    expect(searchShotText(shots, "most")).toEqual([]);
  });

  it("does not match structured fields, only free text", () => {
    const shots = [shot({ injectionSite: "thigh", testosteroneEster: "cypionate" })];
    expect(searchShotText(shots, "thigh")).toEqual([]);
  });
});

describe("sortShots", () => {
  it("defaults to newest-first", () => {
    const a = shot({ date: "2026-07-01" });
    const b = shot({ date: "2026-07-20" });
    expect(sortShots([a, b]).map((s) => s.date)).toEqual(["2026-07-20", "2026-07-01"]);
  });

  it("orders oldest-first when asked", () => {
    const a = shot({ date: "2026-07-01" });
    const b = shot({ date: "2026-07-20" });
    expect(sortShots([b, a], "oldest").map((s) => s.date)).toEqual([
      "2026-07-01",
      "2026-07-20",
    ]);
  });

  it("breaks a tie by the order shots were logged, in both directions", () => {
    // Time is optional, so same-day shots tie routinely, and the comparator now
    // reports a tie rather than ranking two random UUIDs. The stored order is
    // the order they were logged (addShot appends), so the last element is the
    // most recently logged — and newest-first must put it FIRST. Leaning on
    // Array#sort's stability alone would not: stability preserves the input
    // order in both directions, so newest-first would have listed the
    // earliest-logged of the tied group first.
    const first = shot({ id: "logged-1st", date: "2026-07-20", notes: "1st" });
    const second = shot({ id: "logged-2nd", date: "2026-07-20", notes: "2nd" });
    const third = shot({ id: "logged-3rd", date: "2026-07-20", notes: "3rd" });
    const stored = [first, second, third];

    expect(sortShots(stored, "newest").map((s) => s.notes)).toEqual([
      "3rd",
      "2nd",
      "1st",
    ]);
    expect(sortShots(stored, "oldest").map((s) => s.notes)).toEqual([
      "1st",
      "2nd",
      "3rd",
    ]);
  });

  it("does not mutate its input", () => {
    const shots = [shot({ date: "2026-07-01" }), shot({ date: "2026-07-20" })];
    const before = shots.map((s) => s.date);
    sortShots(shots);
    expect(shots.map((s) => s.date)).toEqual(before);
  });
});

describe("takeRecent", () => {
  it("returns the newest n shots", () => {
    const shots = [
      shot({ date: "2026-07-01" }),
      shot({ date: "2026-07-10" }),
      shot({ date: "2026-07-20" }),
    ];
    expect(takeRecent(shots, 2).map((s) => s.date)).toEqual(["2026-07-20", "2026-07-10"]);
  });

  it("includes a shot logged on a day that already has a full teaser's worth", () => {
    // The Home teaser is the only place the just-logged row can appear, so an
    // arbitrary tiebreak could push it out entirely — three same-day shots and
    // the newest one is invisible.
    const stored = [
      shot({ id: "zzz1", date: "2026-08-12", notes: "older A" }),
      shot({ id: "zzz2", date: "2026-08-12", notes: "older B" }),
      shot({ id: "zzz3", date: "2026-08-12", notes: "older C" }),
      shot({ id: "aaa-new", date: "2026-08-12", notes: "just logged" }),
    ];
    expect(takeRecent(stored, 3).map((s) => s.notes)).toEqual([
      "just logged",
      "older C",
      "older B",
    ]);
  });

  it("returns [] for n <= 0 and all shots when n exceeds the count", () => {
    const shots = [shot(), shot()];
    expect(takeRecent(shots, 0)).toEqual([]);
    expect(takeRecent(shots, -1)).toEqual([]);
    expect(takeRecent(shots, 5)).toHaveLength(2);
  });
});

describe("paginate", () => {
  it("returns everything with hasMore false when no page is given", () => {
    const shots = [shot(), shot(), shot()];
    const page = paginate(shots);
    expect(page.items).toHaveLength(3);
    expect(page.total).toBe(3);
    expect(page.hasMore).toBe(false);
    // Fresh array, not the caller's reference — mutating items never touches source.
    expect(page.items).not.toBe(shots);
  });

  it("slices a window and reports more remaining", () => {
    const shots = [shot(), shot(), shot(), shot(), shot()];
    const page = paginate(shots, { offset: 0, limit: 2 });
    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(5);
    expect(page.hasMore).toBe(true);
  });

  it("reports hasMore false on the last window", () => {
    const shots = [shot(), shot(), shot()];
    const page = paginate(shots, { offset: 2, limit: 2 });
    expect(page.items).toHaveLength(1);
    expect(page.hasMore).toBe(false);
  });

  it("clamps a negative offset and non-positive limit", () => {
    const shots = [shot(), shot()];
    expect(paginate(shots, { offset: -5, limit: 1 }).items).toHaveLength(1);
    // A zero-width window makes no progress, so hasMore is false even though
    // shots remain — reporting "more" would strand a "Load more" that advances
    // by limit.
    const none = paginate(shots, { offset: 0, limit: 0 });
    expect(none.items).toEqual([]);
    expect(none.hasMore).toBe(false);
  });
});

describe("queryShots", () => {
  it("returns all shots newest-first for an empty query", () => {
    const a = shot({ date: "2026-07-01" });
    const b = shot({ date: "2026-07-20" });
    const page = queryShots([a, b]);
    expect(page.items.map((s) => s.date)).toEqual(["2026-07-20", "2026-07-01"]);
    expect(page.total).toBe(2);
    expect(page.hasMore).toBe(false);
  });

  it("composes filter → search → sort → paginate with total before pagination", () => {
    const shots = [
      shot({ date: "2026-07-01", injectionSite: "thigh", notes: "sore" }),
      shot({ date: "2026-07-10", injectionSite: "thigh", notes: "sore spot" }),
      shot({ date: "2026-07-20", injectionSite: "glute", notes: "sore" }),
      shot({ date: "2026-07-25", injectionSite: "thigh", notes: "fine" }),
    ];
    const page = queryShots(shots, {
      filter: { site: "thigh" },
      text: "sore",
      sort: "oldest",
      page: { offset: 0, limit: 1 },
    });
    // thigh + "sore" matches two shots; oldest-first, first page of one.
    expect(page.items.map((s) => s.date)).toEqual(["2026-07-01"]);
    expect(page.total).toBe(2);
    expect(page.hasMore).toBe(true);
  });
});
