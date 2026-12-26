import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TrendsView } from "../TrendsView";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";

const TODAY = "2026-12-17";
const dateOnly: ShotEntry[] = [
  { id: "a", date: "2026-10-28" },
  { id: "b", date: "2026-11-25" },
  { id: "c", date: "2026-12-09" },
];

const view = (shots: ShotEntry[], profile: Partial<Profile> = {}) =>
  render(
    <TrendsView
      shots={shots}
      profile={profile}
      today={TODAY}
      range="all"
      onRangeChange={vi.fn()}
      onEditShot={vi.fn()}
      onSetSchedule={vi.fn()}
    />,
  );

/** The empty charts in the card whose sentence matches, and the first. */
const chartsFor = (sentence: RegExp) =>
  within(screen.getByText(sentence).closest("section")!).getAllByTestId("empty-chart");
const chartFor = (sentence: RegExp) => chartsFor(sentence)[0];

describe("Trends charts with nothing to draw", () => {
  it("draws an empty chart in every card when shots have only a date", () => {
    const { container } = view(dateOnly, { bleedingOn: true, crampingOn: true });
    const cards = container.querySelectorAll(".trends__card");
    expect(cards).toHaveLength(5);
    for (const card of cards) {
      // The shot site card has two: pain and bleeding, then lumps and soreness.
      const charts = /each shot site/.test(card.textContent!) ? 2 : 1;
      expect(within(card as HTMLElement).getAllByTestId("empty-chart")).toHaveLength(charts);
    }
  });

  it.each([
    [/^A chart of which shots were early or late/, ["Planned", "later", "earlier", "Nov"]],
    [/^A chart of when your mood or energy/, ["Right after", "Here and there", "Right before", "Most days"]],
    [/^A chart of your spotting or menstrual bleeding/, ["Spotting or menstrual bleeding", "Spotting", "Heavy", "Nov"]],
    [/^Charts comparing pain/, ["Moderate/severe pain", "Bled more than a drop", "Shot site 1", "All shots"]],
    [/^A chart of your dose/, ["Higher", "Lower", "Nov"]],
  ])("labels the empty chart under %s", (sentence, labels) => {
    view(dateOnly, { bleedingOn: true });
    const chart = chartFor(sentence);
    for (const label of labels) {
      expect(within(chart).getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("draws the timing chart empty until a shot has a planned day", () => {
    view(dateOnly, { scheduleMode: "grid", intervalDays: 7, shotDays: ["wednesday"] });
    expect(chartFor(/how close each shot was to its planned day/)).toBeInTheDocument();
  });

  // Storage can hold a hand-edited shot with no real date. The month axis
  // looped forever on one, freezing the app.
  it("still draws with a date that isn't a real day", () => {
    view([...dateOnly, { id: "bad", date: "2026-13-40" }]);
    expect(within(chartFor(/^A chart of your dose/)).getByText("Nov")).toBeInTheDocument();
  });

  // One sentence stands for every chart, so no one chart is drawn under it.
  it("draws no chart when nothing is logged", () => {
    view([]);
    expect(screen.getByText(/^Once you log your first shot/)).toBeInTheDocument();
    expect(screen.queryByTestId("empty-chart")).toBeNull();
  });

  it("uses the shot sites already logged, not made-up ones", () => {
    view([
      { id: "a", date: "2026-12-02", injectionSite: "glute", injectionSitePosition: "left" },
      { id: "b", date: "2026-12-09", injectionSite: "glute", injectionSitePosition: "right" },
    ]);
    const charts = chartsFor(/^Charts comparing pain/);
    expect(charts).toHaveLength(2);
    for (const chart of charts) {
      expect(within(chart).getByText("Glute")).toBeInTheDocument();
      expect(within(chart).getByText("Left")).toBeInTheDocument();
      expect(within(chart).queryByText(/Shot site/)).toBeNull();
    }
    expect(within(charts[1]).getByText("Sore for days")).toBeInTheDocument();
  });

  it("draws it under the counts too, when pain and lumps are answered but no site is", () => {
    view([{ id: "a", date: "2026-12-09", pain: "moderate", afterLump: true }]);
    expect(
      within(chartFor(/^Add the shot site/)).getByText("Shot site 1"),
    ).toBeInTheDocument();
  });

  // Nothing drawn may look like one of their shots, and nothing can be tapped.
  it("puts no marks on them, and hides them from screen readers", () => {
    view(dateOnly, { bleedingOn: true, crampingOn: true });
    for (const chart of screen.getAllByTestId("empty-chart")) {
      expect(chart).toHaveAttribute("aria-hidden", "true");
      expect(
        chart.querySelector("circle, path, [data-bar], .sitebars__bar, button, [tabindex]"),
      ).toBeNull();
    }
  });

  it("goes once the chart has something to draw", () => {
    view(
      [
        {
          id: "a", date: "2026-12-09", plannedFor: "2026-12-09", offDays: "right-before",
          injectionSite: "glute", pain: "mild", doseMg: 50,
        },
      ],
      { scheduleMode: "grid", intervalDays: 7, shotDays: ["wednesday"] },
    );
    expect(screen.queryByTestId("empty-chart")).toBeNull();
  });
});
