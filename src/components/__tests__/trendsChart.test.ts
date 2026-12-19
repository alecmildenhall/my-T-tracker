import { describe, expect, it } from "vitest";
import { monthTicks } from "../trendsChart";

const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
// A wide pixel scale, so no tick is skipped for crowding.
const toX = (ms: number) => (ms / 86_400_000) * 2;

describe("monthTicks", () => {
  it("labels months by name inside one calendar year", () => {
    expect(monthTicks(t("2026-09-15"), t("2026-12-17"), toX).map((x) => x.label)).toEqual([
      "Oct",
      "Nov",
      "Dec",
    ]);
  });

  it("names the year in place of Jan when the span crosses a year, so Jan never repeats unnamed", () => {
    expect(
      monthTicks(t("2025-11-10"), t("2026-02-20"), toX).map((x) => x.label),
    ).toEqual(["Dec", "2026", "Feb"]);
  });

  it("names every January over two years", () => {
    const labels = monthTicks(t("2024-12-01"), t("2026-12-17"), (ms) => ms / 86_400_000 * 2).map(
      (x) => x.label,
    );
    expect(labels).toContain("2025");
    expect(labels).toContain("2026");
    expect(labels).not.toContain("Jan");
  });
});
