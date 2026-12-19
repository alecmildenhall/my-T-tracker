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

  // Code review, 2026-12-19: two years on a 320px phone fit a tick about
  // every fourth month, and which months survive depended on where the range
  // started. Starting in February the Januaries were skipped for crowding, so
  // the axis read "Mar Jul Nov Mar Jul Nov" and never said which year.
  it("keeps every January when crowding thins the ticks, whatever month the span starts in", () => {
    const plot = 320 - 54 - 8 - 8;
    for (const start of ["2024-12-20", "2025-02-10", "2025-03-05", "2025-06-30", "2025-10-01"]) {
      const x0 = t(start);
      const x1 = x0 + 730 * 86_400_000;
      const ticks = monthTicks(x0, x1, (ms) => 62 + ((ms - x0) / (x1 - x0)) * plot);
      const years = new Set<string>();
      for (let y = new Date(x0).getUTCFullYear() + 1; Date.UTC(y, 0, 1) <= x1; y++) {
        years.add(String(y));
      }
      const labels = ticks.map((x) => x.label);
      for (const y of years) expect(labels, start).toContain(y);
      // Still never crowded.
      for (let i = 1; i < ticks.length; i++) {
        expect(ticks[i].x - ticks[i - 1].x, start).toBeGreaterThanOrEqual(34);
      }
    }
  });
});

