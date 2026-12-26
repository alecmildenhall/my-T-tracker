import { describe, it, expect } from "vitest";
import { buildBackup, toJson, toCsv, escapeCsvCell } from "../exportData";
import { APP_NAME, APP_VERSION, FORMAT_VERSION } from "../../appMeta";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";

let counter = 0;
const shot = (over: Partial<ShotEntry>): ShotEntry => ({
  id: `shot-${counter++}`,
  date: "2026-07-12",
  ...over,
});

describe("buildBackup", () => {
  it("wraps shots in a versioned envelope with app metadata", () => {
    const backup = buildBackup([shot({ doseMg: 50 })]);
    expect(backup.app).toBe(APP_NAME);
    expect(backup.formatVersion).toBe(FORMAT_VERSION);
    expect(backup.appVersion).toBe(APP_VERSION);
    expect(typeof backup.exportedAt).toBe("string");
    expect(backup.shots).toHaveLength(1);
  });

  it("orders shots chronologically (oldest first), tie-broken by time", () => {
    const backup = buildBackup([
      shot({ date: "2026-07-10", time: "18:00" }),
      shot({ date: "2026-07-12" }),
      shot({ date: "2026-07-10", time: "08:00" }),
    ]);
    expect(backup.shots.map((s) => `${s.date} ${s.time ?? ""}`.trim())).toEqual(
      ["2026-07-10 08:00", "2026-07-10 18:00", "2026-07-12"],
    );
  });

  it("does not mutate the input array", () => {
    const input = [shot({ date: "2026-07-12" }), shot({ date: "2026-07-10" })];
    const snapshot = input.map((s) => s.id);
    buildBackup(input);
    expect(input.map((s) => s.id)).toEqual(snapshot);
  });

  it("drops unknown fields on a shot (DTO allowlist parity with import)", () => {
    // A field a future build (or a hand-edit) left on the object must not ride
    // into the file, or a stricter importer would reject the whole backup.
    const dirty = {
      id: "x",
      date: "2026-07-12",
      evil: "surprise",
    } as unknown as ShotEntry;
    const backup = buildBackup([dirty]);
    expect(backup.shots[0]).toEqual({ id: "x", date: "2026-07-12" });
  });

  it("drops a blank shot field so the file stays importable", () => {
    // A "" would be rejected by the strict import schema (min(1)); the exporter
    // must never emit one, or the user's own backup can't be re-imported.
    const dirty = {
      id: "x",
      date: "2026-07-12",
      injectionSite: "",
    } as unknown as ShotEntry;
    const backup = buildBackup([dirty]);
    expect(backup.shots[0]).toEqual({ id: "x", date: "2026-07-12" });
  });
});

describe("buildBackup — profile", () => {
  it("includes the profile when it has any field set", () => {
    const backup = buildBackup([shot({})], {
      startDate: "2025-01-15",
      preferredName: "Lou",
    });
    expect(backup.profile).toEqual({
      startDate: "2025-01-15",
      preferredName: "Lou",
    });
  });

  it("omits the profile key entirely when nothing is set", () => {
    const backup = buildBackup([shot({})], {});
    expect("profile" in backup).toBe(false);
  });

  it("omits the profile key when no profile argument is passed", () => {
    const backup = buildBackup([shot({})]);
    expect("profile" in backup).toBe(false);
  });

  it("copies the profile rather than referencing it", () => {
    const profile = { preferredName: "Sam" };
    const backup = buildBackup([shot({})], profile);
    profile.preferredName = "changed";
    expect(backup.profile).toEqual({ preferredName: "Sam" });
  });

  it("drops unknown fields on the profile (DTO allowlist)", () => {
    const dirty = { preferredName: "Lou", theme: "dark" } as unknown as Profile;
    const backup = buildBackup([shot({})], dirty);
    expect(backup.profile).toEqual({ preferredName: "Lou" });
  });

  it("omits the profile key when its only field is blank", () => {
    const blank = { preferredName: "   " } as unknown as Profile;
    const backup = buildBackup([shot({})], blank);
    expect("profile" in backup).toBe(false);
  });
});

describe("toJson", () => {
  it("produces parseable JSON of the envelope", () => {
    const parsed = JSON.parse(toJson([shot({ offDays: "right-before" })]));
    expect(parsed.app).toBe(APP_NAME);
    expect(parsed.shots[0].offDays).toBe("right-before");
  });

  it("serializes the profile when present", () => {
    const parsed = JSON.parse(toJson([shot({})], { preferredName: "Lou" }));
    expect(parsed.profile).toEqual({ preferredName: "Lou" });
  });
});

describe("escapeCsvCell", () => {
  it("returns an empty string for undefined", () => {
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("passes plain values through unchanged", () => {
    expect(escapeCsvCell("thigh")).toBe("thigh");
    expect(escapeCsvCell(50)).toBe("50");
  });

  it("quotes and doubles embedded quotes (RFC 4180)", () => {
    expect(escapeCsvCell('he said "ow"')).toBe('"he said ""ow"""');
  });

  it("quotes values containing commas or newlines", () => {
    expect(escapeCsvCell("left, upper")).toBe('"left, upper"');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralises formula-injection leading characters", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("+cmd")).toBe("'+cmd");
    expect(escapeCsvCell("-2")).toBe("'-2");
    expect(escapeCsvCell("@ref")).toBe("'@ref");
  });

  it("quotes a cell that is both a formula and contains a comma", () => {
    // guard prefix first, then RFC quoting wraps the whole thing
    expect(escapeCsvCell("=1,2")).toBe('"\'=1,2"');
  });

  it("neutralises a formula hidden behind leading whitespace", () => {
    expect(escapeCsvCell(" =cmd")).toBe("' =cmd");
    expect(escapeCsvCell("\t=cmd")).toBe("'\t=cmd");
  });

  it("does not prefix benign leading whitespace", () => {
    expect(escapeCsvCell("  hello world")).toBe("  hello world");
  });
});

describe("toCsv", () => {
  it("starts with a UTF-8 BOM and a header row", () => {
    const csv = toCsv([]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    // The whole header, not a fragment: this is the row a provider reads and
    // a spreadsheet keys on, so a column appearing, vanishing or moving should
    // be a deliberate edit here rather than something a substring match waves
    // through. `plannedFor` sits beside the date it belongs to.
    expect(csv.slice(1).split("\r\n")[0]).toBe(
      "date,plannedFor,time,doseMg,injectionSite,injectionSitePosition," +
        "testosteroneEster,carrierOil,pain,siteBleed,offDays,afterSoreness,afterLump," +
        "notes",
    );
  });

  /** The data row, not the whole file. Asserting against the whole CSV is how a
   *  guard goes vacuous here: the header ends in `notes`, so `toContain("no")`
   *  matches whatever the row says — it passes with the `format` deleted. The
   *  header test above makes the same argument for the same reason. */
  const dataRow = (csv: string) => csv.slice(1).split("\r\n")[1];

  it("writes the settled answers as prose, never as stored values", () => {
    // Nothing pinned this: the only test touching these columns asserted the
    // HEADER, so deleting either `format` left the whole suite green while the
    // file a provider reads said "several-days" and "true".
    const csv = toCsv([shot({ afterSoreness: "several-days", afterLump: true })]);
    expect(dataRow(csv)).toBe("2026-07-12,,,,,,,,,,,Sore for several days,yes,");
  });

  it("writes 'no' for a lump answered no, which is not the same as unanswered", () => {
    // `false` has to survive the whole way out. A truthiness check anywhere on
    // this path turns "I checked, there was none" into "nobody asked", and the
    // empty column beside it is what that failure would look like.
    expect(dataRow(toCsv([shot({ afterLump: false })]))).toBe(
      "2026-07-12,,,,,,,,,,,,no,",
    );
  });

  it("blanks a settled value the JSON backup would drop", () => {
    // Same agreement the planned date keeps below: sanitizeShots protects the
    // SHOT rather than each field, so a hand-edited or legacy value reaches
    // here and must not be written verbatim into a clinical file.
    const csv = toCsv([
      shot({ afterSoreness: "ages" as never, afterLump: "yes" as never }),
    ]);
    expect(dataRow(csv)).toBe("2026-07-12,,,,,,,,,,,,,");
  });

  it("writes shot site bleeding so the cell reads on its own", () => {
    // "drop" and "more" are fragments: more than what is only on screen.
    const cell = (siteBleed: unknown) =>
      dataRow(toCsv([shot({ siteBleed } as Partial<ShotEntry>)])).split(",")[9];
    expect(cell("none")).toBe("No bleeding");
    expect(cell("drop")).toBe("A drop");
    expect(cell("more")).toBe("More than a drop");
    expect(cell(undefined)).toBe("");
    expect(cell("gushing")).toBe("");
  });

  it("leaves out a planned date the JSON backup would drop", () => {
    // The two exports have to agree. sanitizeShots is deliberately lenient —
    // it protects the shot, not each field — while pickShotFields drops an
    // out-of-range plannedFor. Ungated, a hand-edited value was missing from
    // the backup and present in the file a provider reads.
    const csv = toCsv([shot({ plannedFor: "9999-01-01" })]);
    expect(csv).not.toContain("9999-01-01");
    const good = toCsv([shot({ plannedFor: "2026-08-05" })]);
    expect(good).toContain("2026-08-05");
  });

  it("uses CRLF line endings", () => {
    const csv = toCsv([shot({ doseMg: 50 })]);
    expect(csv).toContain("\r\n");
  });

  it("emits one row per shot, chronological, with escaped notes", () => {
    const csv = toCsv([
      shot({ date: "2026-07-12", notes: "hurt, a lot" }),
      shot({ date: "2026-07-10", notes: "fine" }),
    ]);
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(3); // header + 2 rows
    expect(lines[1]).toContain("2026-07-10");
    expect(lines[1].endsWith("fine")).toBe(true);
    expect(lines[2]).toContain('"hurt, a lot"');
  });
});
