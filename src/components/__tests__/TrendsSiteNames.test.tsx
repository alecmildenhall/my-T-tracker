import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SiteCompareCard } from "../TrendsSiteCards";
import type { ShotEntry } from "../../types/shot";

// A phone's card at 390px. jsdom has no layout, so whether a word really
// splits is a browser check; this pins the room each box is given.
const real = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
beforeEach(() =>
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 319 }),
);
afterEach(() => Object.defineProperty(Element.prototype, "clientWidth", real));

const shots = (sites: [string | undefined, string][]): ShotEntry[] =>
  sites.map(([injectionSitePosition, injectionSite], i) => ({
    id: `s${i}`,
    date: `2026-11-${String(i + 1).padStart(2, "0")}`,
    injectionSite,
    injectionSitePosition,
    pain: "moderate",
  }));

/** Each line's boxes with the share of the width each one gets. */
const boxes = (s: ShotEntry[]) =>
  [...render(<SiteCompareCard shots={s} />).container.querySelectorAll<HTMLElement>(
    ".sitebars__plot",
  )].map((plot) => {
    const shares = [...plot.style.gridTemplateColumns.matchAll(/([\d.]+)fr/g)].map((m) => +m[1]);
    return [...plot.querySelectorAll(".sitebars__name")].map((n, i) => ({
      name: n.textContent,
      px: (shares[i] / shares.reduce((a, b) => a + b, 0)) * (319 - 62),
    }));
  });

describe("shot site boxes with long names", () => {
  it("gives a box room for the longest word of its name", () => {
    const all = boxes(
      shots([
        [undefined, "abdomen, two inches from the navel"],
        ["left", "ventrogluteal area"],
        ["middle", "ventrogluteal area"],
        ["right", "ventrogluteal area"],
        ["left", "thigh"],
        ["right", "thigh"],
      ]),
    ).flat();
    expect(all).toHaveLength(3);
    expect(all.find((b) => b.name?.startsWith("Abdomen"))!.px).toBeGreaterThan(60);
  });

  it("doesn't let one endless word squeeze the other boxes", () => {
    const all = boxes(
      shots([["left", "x".repeat(60)], ["left", "thigh"], ["middle", "thigh"], ["right", "thigh"]]),
    ).flat();
    expect(all.find((b) => b.name === "Thigh")!.px).toBeGreaterThan(100);
  });

  it("keeps the usual shot sites as they were, sized by their columns", () => {
    const lines = boxes(
      shots([
        ["left", "stomach"], ["right", "stomach"], ["left", "thigh"],
        ["right", "thigh"], ["left", "glute"], ["right", "glute"],
      ]),
    );
    expect(lines).toHaveLength(1);
    expect(new Set(lines[0].map((b) => Math.round(b.px))).size).toBe(1);
  });

  it("never splits an ordinary position under its columns", () => {
    const { container } = render(
      <SiteCompareCard
        shots={shots([
          ["middle", "glute"], ["left", "glute"], [undefined, "glute"],
          ["supercalifragilistic", "glute"],
        ])}
      />,
    );
    const whole = [...container.querySelectorAll(".sitebars__label--whole")];
    expect(whole.map((l) => l.textContent)).toEqual(["Left", "Middle", "No position"]);
  });
});
