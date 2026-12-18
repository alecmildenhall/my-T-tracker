import { describe, it, expect, beforeEach } from "vitest";
import {
  OPTIONAL_FIELDS,
  answerLabel,
  countAnswered,
  eraseAnswers,
  fieldName,
  fieldsOn,
  normalizeFieldName,
  optionalField,
} from "../optionalFields";
import { toCsv, buildBackup } from "../exportData";
import { pickProfileFields, pickShotFields } from "../backupDto";
import { backupSchema } from "../shotSchema";
import { filterShots } from "../shotQuery";
import {
  countActiveFacets,
  emptyHistoryQuery,
  withOptionalBand,
  withoutHiddenFacets,
} from "../historyQuery";
import type { ShotEntry } from "../../types/shot";

beforeEach(() => localStorage.clear());

const bleeding = optionalField("bleeding");
const cramping = optionalField("cramping");

const shots: ShotEntry[] = [
  { id: "a", date: "2026-06-01", bleeding: "light", cramping: "mild" },
  { id: "b", date: "2026-06-08", bleeding: "none" },
  { id: "c", date: "2026-06-15", notes: "nothing else" },
];

describe("the two fields are one shape", () => {
  it("offer four answers each, in order", () => {
    expect(bleeding.answers.map((a) => a.value)).toEqual([
      "none",
      "spotting",
      "light",
      "heavy",
    ]);
    expect(cramping.answers.map((a) => a.value)).toEqual([
      "none",
      "mild",
      "moderate",
      "severe",
    ]);
  });

  it("never offer a preset name that is also an answer", () => {
    // "Spotting" would read "Spotting: spotting" on a History row.
    for (const def of OPTIONAL_FIELDS) {
      const answers = def.answers.map((a) => a.label.toLowerCase());
      for (const p of def.presets) {
        expect(answers).not.toContain(p.toLowerCase());
      }
    }
  });

  it("never call bleeding breakthrough, and never call cramping menstrual", () => {
    expect(JSON.stringify(bleeding).toLowerCase()).not.toContain("breakthrough");
    expect(cramping.hint.toLowerCase()).not.toContain("menstrual");
    expect(bleeding.hint).toBe(
      "Track spotting or menstrual bleeding with your shots",
    );
    expect(cramping.hint).toBe(
      "Track cramping with your shots, with or without a period",
    );
  });
});

describe("names", () => {
  it("default to the field's own name until one is chosen", () => {
    expect(fieldName(bleeding, {})).toBe("Bleeding");
    expect(fieldName(bleeding, { bleedingName: "period" })).toBe("Period");
    expect(fieldName(cramping, { crampingName: "  " })).toBe("Cramping");
  });

  it("are trimmed, bounded, and blank means the default", () => {
    expect(normalizeFieldName("  cycle  ")).toBe("cycle");
    expect(normalizeFieldName("   ")).toBeUndefined();
    expect(normalizeFieldName(42)).toBeUndefined();
    expect(normalizeFieldName("x".repeat(40))).toHaveLength(24);
  });
});

describe("answers", () => {
  it("are labelled only when this build can read them", () => {
    expect(answerLabel(bleeding, "heavy")).toBe("Heavy");
    expect(answerLabel(bleeding, "mild")).toBeUndefined();
  });

  it("are counted whether the field is on or off", () => {
    expect(countAnswered(bleeding, shots)).toBe(2);
    expect(countAnswered(cramping, shots)).toBe(1);
  });

  it("erase removes only that field, and leaves everything else", () => {
    const out = eraseAnswers(bleeding, shots);
    expect(out.map((s) => s.bleeding)).toEqual([undefined, undefined, undefined]);
    expect(out[0]).not.toHaveProperty("bleeding");
    expect(out[0].cramping).toBe("mild");
    expect(out[2]).toBe(shots[2]);
  });

  it("fieldsOn keeps a fixed order", () => {
    expect(
      fieldsOn({ crampingOn: true, bleedingOn: true }).map((d) => d.id),
    ).toEqual(["bleeding", "cramping"]);
    expect(fieldsOn({ bleedingOn: false })).toEqual([]);
  });
});

describe("CSV", () => {
  const header = (csv: string) => csv.replace(/^\uFEFF/, "").split("\r\n")[0];
  const row = (csv: string, i = 1) => csv.split("\r\n")[i];

  it("has no column for a field that is off, even with answers stored", () => {
    // Off hides it everywhere, including the file a provider reads. Not even an
    // empty header naming the subject.
    const csv = toCsv(shots, {});
    expect(header(csv)).not.toMatch(/bleeding|cramping/);
  });

  it("adds a column per field that is on, before notes, written out", () => {
    const csv = toCsv(shots, { bleedingOn: true, crampingOn: true });
    expect(header(csv).endsWith(",bleeding,cramping,notes")).toBe(true);
    expect(row(csv).endsWith(",Light,Mild,")).toBe(true);
    expect(row(csv, 2).endsWith(",None,,")).toBe(true);
  });

  it("only the one that is on", () => {
    const csv = toCsv(shots, { crampingOn: true });
    expect(header(csv)).not.toContain("bleeding");
    expect(header(csv).endsWith(",cramping,notes")).toBe(true);
  });

  it("heads each column with the name the user chose", () => {
    // Settings says the chosen name is used in the CSV, and someone who renamed
    // Bleeding to avoid the word must not find it in a file they hand over.
    const csv = toCsv(shots, {
      bleedingOn: true,
      bleedingName: "Period",
      crampingOn: true,
      crampingName: "aches & pains",
    });
    expect(header(csv).endsWith(",Period,aches & pains,notes")).toBe(true);
    expect(header(csv)).not.toMatch(/bleeding|cramping/i);
  });

  it("escapes a chosen name like any cell", () => {
    const csv = toCsv(shots, { bleedingOn: true, bleedingName: '=1+1, "x"' });
    expect(header(csv).endsWith(`,"'=1+1, ""x""",notes`)).toBe(true);
  });

  it("keeps a chosen name from duplicating another column", () => {
    // A header two columns share is ambiguous to anything reading the file.
    const csv = toCsv(shots, {
      bleedingOn: true,
      bleedingName: "Notes",
      crampingOn: true,
      crampingName: "Notes",
    });
    const cols = header(csv).split(",");
    expect(new Set(cols.map((c) => c.toLowerCase())).size).toBe(cols.length);
    expect(header(csv).endsWith(",bleeding,cramping,notes")).toBe(true);
  });

  it("blanks a value this build cannot read rather than writing it raw", () => {
    const junk = { id: "j", date: "2026-06-01", bleeding: "gushing" } as unknown as ShotEntry;
    expect(row(toCsv([junk], { bleedingOn: true })).endsWith(",,")).toBe(true);
  });
});

describe("JSON backup", () => {
  it("keeps every answer even while the field is off", () => {
    // The backup is the user's own copy; switching off must never lose data.
    const backup = buildBackup(shots, {});
    expect(backup.shots[0].bleeding).toBe("light");
    expect(backup.shots[0].cramping).toBe("mild");
  });

  it("drops an unreadable answer rather than writing one import would refuse", () => {
    const junk = { id: "j", date: "2026-06-01", cramping: "agony" } as unknown as ShotEntry;
    expect(pickShotFields(junk)).not.toHaveProperty("cramping");
  });

  it("round-trips the switches and names, so a restore does not revert them", () => {
    // CLAUDE.md: a Profile field missing from pickProfileFields silently
    // reverts on the user's own backup.
    const profile = {
      bleedingOn: true,
      crampingOn: false,
      bleedingName: "period",
      crampingName: "aches",
    };
    expect(pickProfileFields(profile)).toEqual(profile);
    const parsed = backupSchema.safeParse(
      JSON.parse(JSON.stringify(buildBackup(shots, profile))),
    );
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.profile).toEqual(profile);
  });

  it("refuses an answer outside the vocabulary on import", () => {
    const bad = JSON.parse(JSON.stringify(buildBackup(shots)));
    bad.shots[0].bleeding = "breakthrough";
    expect(backupSchema.safeParse(bad).success).toBe(false);
  });
});

describe("History filter", () => {
  it("matches exactly, and an unanswered shot never matches", () => {
    expect(filterShots(shots, { bleeding: "none" }).map((s) => s.id)).toEqual([
      "b",
    ]);
    expect(filterShots(shots, { cramping: "mild" }).map((s) => s.id)).toEqual([
      "a",
    ]);
  });

  it("validates what the select produced", () => {
    const q = withOptionalBand(emptyHistoryQuery, bleeding, "light");
    expect(q.filter.bleeding).toBe("light");
    expect(withOptionalBand(q, bleeding, "").filter.bleeding).toBeUndefined();
    expect(withOptionalBand(q, bleeding, "mild").filter.bleeding).toBeUndefined();
    expect(countActiveFacets(q)).toBe(1);
  });

  it("stops filtering, and stops counting, once the field is switched off", () => {
    const q = withOptionalBand(emptyHistoryQuery, bleeding, "light");
    expect(withoutHiddenFacets(q, { bleedingOn: true })).toBe(q);
    const hidden = withoutHiddenFacets(q, {});
    expect(hidden.filter).not.toHaveProperty("bleeding");
    expect(countActiveFacets(hidden)).toBe(0);
  });
});
