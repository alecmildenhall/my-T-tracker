// The "already celebrated" flag has to survive a backup and a restore, or the
// moment would play a second time on the new phone.
import { describe, expect, it } from "vitest";
import { hasProfileData, pickProfileFields } from "../backupDto";
import { profileSchema } from "../shotSchema";
import type { Profile } from "../../types/profile";

describe("celebratedMilestone in a backup", () => {
  it("is exported, and accepted back", () => {
    const p: Profile = { startDate: "2025-07-26", celebratedMilestone: "2026-07-26" };
    expect(pickProfileFields(p)).toEqual(p);
    expect(profileSchema.parse(p)).toEqual(p);
  });

  it.each(["", "soon", "2026-02-30", "9999-01-01", 12, null])("never carries %s", (v) => {
    expect(pickProfileFields({ celebratedMilestone: v } as unknown as Profile)).toEqual({});
  });

  it("does not count as someone's data on its own", () => {
    expect(hasProfileData({ celebratedMilestone: "2026-07-26" })).toBe(false);
  });
});
