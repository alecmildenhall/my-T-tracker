import { describe, it, expect, vi, beforeEach, onTestFinished } from "vitest";
import { render, screen, fireEvent, within, act, cleanup, configure } from "@testing-library/react";
import { useState } from "react";
import { TrendsView, type ShotField } from "../TrendsView";
import type { TrendsRange } from "../../utils/trends";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { formatDateForDisplay, formatTimeForDisplay } from "../../utils/datetime";
import { expectFocusSettled, withFocusGuard } from "../../test/focus";

beforeEach(() => localStorage.clear());

const TODAY = "2026-12-17";
const fmt = (d: string) => formatDateForDisplay(d, TODAY);

const weekly: Pick<Profile, "shotDays" | "intervalDays" | "scheduleMode"> = {
  shotDays: ["wednesday"],
  intervalDays: 7,
  scheduleMode: "grid",
};
const notTracking: Pick<Profile, "scheduleMode" | "intervalDays"> = {
  scheduleMode: "none",
};

/** A year of history, so every range is on offer. */
const yearOfShots: ShotEntry[] = [
  { id: "old", date: "2025-12-03", plannedFor: "2025-12-03" },
  { id: "a", date: "2026-11-25", plannedFor: "2026-11-25", offDays: "none" },
  { id: "b", date: "2026-12-04", plannedFor: "2026-12-02", offDays: "right-before", doseMg: 50 },
  { id: "c", date: "2026-12-09", plannedFor: "2026-12-09" },
];

const Harness = ({
  shots,
  profile = weekly,
  onEditShot = vi.fn(),
}: {
  shots: ShotEntry[];
  profile?: Partial<Profile>;
  onEditShot?: (shot: ShotEntry, field?: ShotField) => void;
}) => {
  const [range, setRange] = useState<TrendsRange>("6m");
  return (
    <TrendsView
      shots={shots}
      profile={profile}
      today={TODAY}
      range={range}
      onRangeChange={setRange}
      onEditShot={onEditShot}
    />
  );
};

const slider = () => screen.getByRole("slider", { name: /timing/i });
/** Where a mark is drawn, whichever shape it is: a circle, or a diamond. */
const middle = (mark: Element) => {
  const n = (name: string) => Number(mark.getAttribute(name));
  return mark.tagName === "rect"
    ? { x: n("x") + n("width") / 2, y: n("y") + n("height") / 2 }
    : { x: n("cx"), y: n("cy") };
};
/** The callout's button: its name is the callout's text, then "See this shot". */
const seeShot = () => screen.getByRole("button", { name: /See this shot$/ });

describe("TrendsView — empty and short histories", () => {
  const NO_SHOTS = "Once you log your first shot, charts here help you spot patterns in how your T shots make you feel and how they feel to take.";

  it("says what the charts help you spot, with no range buttons, when nothing is logged", () => {
    render(<Harness shots={[]} />);
    expect(screen.getByText(NO_SHOTS)).toBeInTheDocument();
    // One card for the whole page, not one empty card per chart.
    expect(document.querySelectorAll(".trends__card")).toHaveLength(1);
    expect(
      screen.queryByRole("group", { name: /time range/i }),
    ).not.toBeInTheDocument();
  });

  it("says the same simple sentence whatever is tracked (Alec, 2026-12-19)", () => {
    for (const profile of [
      notTracking,
      { ...weekly, bleedingOn: true, crampingOn: true },
      { ...notTracking, bleedingOn: true, crampingOn: true },
      { ...notTracking, crampingOn: true },
    ]) {
      const { unmount } = render(<Harness shots={[]} profile={profile} />);
      expect(screen.getByText(NO_SHOTS)).toBeInTheDocument();
      unmount();
    }
  });

  it("says the range is empty, rather than promising a future shot, when every shot is older than it", () => {
    // Found in the UI pass: with shots logged only a year ago, the default
    // 6-month view said "Shows up from the next shot you log." and, when not
    // tracking, asked you to answer a question you already had.
    const old: ShotEntry[] = [
      { id: "o1", date: "2025-12-03", plannedFor: "2025-12-03", offDays: "none" },
      { id: "o2", date: "2026-01-07", plannedFor: "2026-01-07", offDays: "none" },
    ];
    for (const profile of [weekly, notTracking]) {
      const { unmount } = render(<Harness shots={old} profile={profile} />);
      expect(screen.getByText("No shots logged in the last 6 months.")).toBeInTheDocument();
      expect(screen.getByText("No shots in this time range.")).toBeInTheDocument();
      expect(screen.queryByText(/appears here/)).toBeNull();
      expect(screen.queryByRole("slider")).toBeNull();
      unmount();
    }
  });

  it("offers no range buttons when the history is shorter than every range", () => {
    render(
      <Harness shots={[{ id: "x", date: "2026-12-09", plannedFor: "2026-12-09" }]} />,
    );
    expect(
      screen.queryByRole("group", { name: /time range/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1 shot logged in total.")).toBeInTheDocument();
  });

  it("waits for a second shot before drawing timing on a rolling rhythm", () => {
    render(
      <Harness
        shots={[{ id: "x", date: "2026-12-09" }]}
        profile={{ intervalDays: 10, scheduleMode: "rolling" }}
      />,
    );
    expect(
      screen.getByText(
        "A chart of how close each shot was to its planned day appears here once you log your second shot.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("says what the timing chart will draw when no shot has a planned day yet", () => {
    render(<Harness shots={[{ id: "x", date: "2026-12-09" }]} />);
    expect(
      screen.getByText(
        "A chart of how close each shot was to its planned day appears here from the next shot you log.",
      ),
    ).toBeInTheDocument();
  });

  it("says what the off-days chart will draw, and where to answer, before anyone has", () => {
    render(<Harness shots={[{ id: "x", date: "2026-12-09" }]} profile={notTracking} />);
    expect(
      screen.getByText(
        "A chart of when your mood or energy felt off between shots appears here once you answer “Any days your mood or energy felt off?” when you log a shot.",
      ),
    ).toBeInTheDocument();
  });
});

describe("TrendsView — range", () => {
  it("defaults to 6 months and counts only the shots inside it", () => {
    render(<Harness shots={yearOfShots} />);
    const group = screen.getByRole("group", { name: /time range/i });
    expect(
      within(group).getByRole("button", { name: "6 months" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText("3 shots logged in the last 6 months."),
    ).toBeInTheDocument();
  });

  it("switches to All and counts everything", () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("4 shots logged in total.")).toBeInTheDocument();
  });
});

describe("TrendsView — timing", () => {
  it("is hidden entirely when no rhythm is tracked, and the off-days chart takes its place", () => {
    render(<Harness shots={yearOfShots} profile={notTracking} />);
    // Scoped to timing: the dose chart below is a slider too.
    expect(screen.queryByRole("slider", { name: /timing/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Mood or energy felt off most often in the days right before a shot.",
      ),
    ).toBeInTheDocument();
    // The count of answered shots is gone (Alec, 2026-12-18): the bar lists
    // what was answered, and nothing else.
    expect(screen.queryByText(/shots answered/)).toBeNull();
    expect(screen.getByText("Right before")).toBeInTheDocument();
    // Only the off answers are columns, with or without a rhythm.
    expect(screen.queryByText("Felt fine")).toBeNull();
  });

  it("leads with a plain sentence and keys the dots by mood and energy", () => {
    render(<Harness shots={yearOfShots} />);
    expect(
      screen.getByText("2 of 3 shots were taken on the planned day."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Mood and energy felt fine before this shot"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Mood or energy felt off before this shot"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Mood and energy weren't answered for this shot"),
    ).toBeInTheDocument();
    // The off-days bar now sits under the timing chart for a rhythm tracker
    // too, since the dots can't say WHEN the off days fell (Alec, 2026-12-18).
    expect(
      screen.getByText(
        "Mood or energy felt off most often in the days right before a shot.",
      ),
    ).toBeInTheDocument();
  });

  it("leaves the key out when no shot in view has the mood question answered", () => {
    render(
      <Harness
        shots={[{ id: "x", date: "2026-12-09", plannedFor: "2026-12-09" }]}
      />,
    );
    expect(
      screen.queryByText("Mood and energy weren't answered for this shot"),
    ).not.toBeInTheDocument();
  });

  it("keeps the axis readable when one shot was far from its planned day", () => {
    // Found in the browser pass: one shot 20 days out drew 41 gridlines and
    // stacked every label on the planned-day line. (Each label is two tspans,
    // so textContent runs the lines together.)
    render(
      <Harness
        shots={[
          ...yearOfShots,
          { id: "far", date: "2026-11-20", plannedFor: "2026-10-31" },
        ]}
      />,
    );
    // Scoped to the timing chart: the dose chart has axis labels of its own.
    const timing = slider();
    const labels = [...timing.querySelectorAll(".trends__axis--label")].map(
      (t) => t.textContent,
    );
    expect(labels).toEqual(["Plannedday", "10 dayslater", "10 daysearlier"]);
    expect(timing.querySelectorAll(".trends__grid").length).toBeLessThanOrEqual(5);
  });

  it("is a slider a keyboard can scrub, starting from the newest shot", () => {
    render(<Harness shots={yearOfShots} />);
    const s = slider();
    expect(s).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    // Nothing selected yet, so the first move lands on the newest shot.
    expect(s).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByTestId("timing-callout").textContent).toMatch(
      new RegExp(`^${fmt("2026-12-09")}: taken on the planned day\\. Mood and energy weren't answered\\.`),
    );
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s).toHaveAttribute("aria-valuenow", "2");
    expect(s.getAttribute("aria-valuetext")).toMatch(
      /: taken 2 days later than planned\. Mood or energy felt off before it\.$/,
    );
    fireEvent.keyDown(s, { key: "Home" });
    expect(s).toHaveAttribute("aria-valuenow", "1");
    fireEvent.keyDown(s, { key: "End" });
    expect(s).toHaveAttribute("aria-valuenow", "3");
  });

  it("scrubs by pointer to the nearest dot", () => {
    render(<Harness shots={yearOfShots} />);
    const s = slider();
    vi.spyOn(s, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 320, bottom: 170, width: 320, height: 170,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    // jsdom has no pointer capture; the chart must not depend on it existing.
    fireEvent.pointerDown(s, { clientX: 319, pointerId: 1 });
    expect(s).toHaveAttribute("aria-valuenow", "3");
    fireEvent.pointerMove(s, { clientX: 60, pointerId: 1 });
    expect(s).toHaveAttribute("aria-valuenow", "1");
    fireEvent.pointerUp(s, { pointerId: 1 });
    // After release, moving the pointer does nothing.
    fireEvent.pointerMove(s, { clientX: 319, pointerId: 1 });
    expect(s).toHaveAttribute("aria-valuenow", "1");
  });
});

describe("TrendsView — callouts", () => {
  const TIMING_HINT = "Tap or drag to see a particular shot.";
  const timingCard = () => slider().closest("section") as HTMLElement;

  it("has one headline on the timing card, and a hint saying what dragging shows", () => {
    render(<Harness shots={yearOfShots} />);
    const card = timingCard();
    expect(card.querySelectorAll(".trends__headline")).toHaveLength(1);
    // No second summary sentence about mood: the key and dots already say it.
    expect(within(card).queryByText(/felt off before \d+ of/)).toBeNull();
    expect(within(card).getByText(TIMING_HINT)).toBeInTheDocument();
  });

  it("puts the picked shot in a callout in the hint's place, with the date in bold", () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.keyDown(slider(), { key: "End" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    const card = timingCard();
    expect(within(card).queryByText(TIMING_HINT)).toBeNull();
    const see = seeShot();
    expect(see).toHaveAccessibleName(
      `${fmt("2026-12-04")}: taken 2 days later than planned. Mood or energy felt off before it. See this shot`,
    );
    expect(within(see).getByText(`${fmt("2026-12-04")}:`).tagName).toBe("STRONG");
    // The headline and key stay put: a legend never disappears.
    expect(within(card).getByText("2 of 3 shots were taken on the planned day.")).toBeInTheDocument();
    expect(within(card).getByText("Mood or energy felt off before this shot")).toBeInTheDocument();
  });

  it("closes on a press off the chart, inside the card or out, and brings the hint back", () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.keyDown(slider(), { key: "End" });
    // On the callout itself: stays.
    fireEvent.pointerDown(seeShot());
    expect(seeShot()).toBeInTheDocument();
    // On the chart: stays (that is a scrub, not a dismissal).
    fireEvent.pointerDown(slider(), { clientX: 0, pointerId: 1 });
    fireEvent.pointerUp(slider(), { pointerId: 1 });
    expect(seeShot()).toBeInTheDocument();
    // On the headline, inside the card: closes.
    fireEvent.pointerDown(within(timingCard()).getByText("2 of 3 shots were taken on the planned day."));
    expect(screen.queryByRole("button", { name: /See this shot$/ })).toBeNull();
    expect(within(timingCard()).getByText(TIMING_HINT)).toBeInTheDocument();
    expect(slider()).toHaveAttribute("aria-valuetext", "No shot selected");
    // Outside the card: closes too.
    fireEvent.keyDown(slider(), { key: "End" });
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("button", { name: /See this shot$/ })).toBeNull();
  });

  it("closes when another card's chart is pressed: one callout open at a time", () => {
    render(<Harness shots={sited.map((x) => ({ ...x, plannedFor: x.date }))} />);
    fireEvent.keyDown(slider(), { key: "End" });
    expect(screen.getByTestId("timing-callout").querySelector(".pin")).not.toBeNull();
    fireEvent.pointerDown(doseSlider(), { clientX: 0, pointerId: 1 });
    fireEvent.pointerUp(doseSlider(), { pointerId: 1 });
    expect(screen.getByTestId("timing-callout").querySelector(".pin")).toBeNull();
    expect(slider()).toHaveAttribute("aria-valuetext", "No shot selected");
  });

  it("closes on Escape while focus is in the card", () => {
    render(<Harness shots={yearOfShots} />);
    slider().focus();
    fireEvent.keyDown(slider(), { key: "End" });
    fireEvent.keyDown(slider(), { key: "Escape" });
    expect(screen.queryByRole("button", { name: /See this shot$/ })).toBeNull();
  });

  it("keeps a bar chart's callout on a tap between bars or on a label, and closes it off the chart", () => {
    render(<Harness shots={sited} />);
    const card = screen.getByText(/most common in your right glute/).closest("section") as HTMLElement;
    const group = within(card).getAllByRole("button", { name: /^Right glute:/ })[0];
    fireEvent.click(group);
    fireEvent.pointerDown(within(card).getAllByText("Left")[1]); // in the lower chart
    fireEvent.pointerDown(card.querySelector(".sitebars__plot")!);
    expect(within(card).getByTestId("pain-bled-callout").querySelector(".pin")).not.toBeNull();
    fireEvent.pointerDown(within(card).getByText("Moderate/severe pain"));
    expect(card.querySelector(".pin")).toBeNull();
    expect(group).toHaveAttribute("aria-pressed", "false");
  });

  it("rests a bar chart's callout by its bars, not at the top of its lane", () => {
    // StrictMode runs effects twice, and the second run hid a lane that was
    // missing in the first, which is the only one a real build gets.
    configure({ reactStrictMode: false });
    onTestFinished(() => {
      configure({ reactStrictMode: true });
      vi.restoreAllMocks();
    });
    // jsdom has no layout, so the places are given: the lane at 0, and the
    // charts starting 100px below its top.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const top = this.closest(".sitebars") ? 100 : 0;
        return { top, bottom: top + 50, height: 50, left: 0, right: 40, width: 40 } as DOMRect;
      },
    );
    render(<Harness shots={sited.map((s) => ({ ...s, offDays: "most-of-the-time" as const }))} />);
    const top = (testId: string) =>
      screen.getByTestId(testId).querySelector<HTMLElement>(".pin")!.style.top;
    fireEvent.click(screen.getAllByRole("button", { name: /^Right glute:/ })[0]);
    expect(top("pain-bled-callout")).toBe("90px"); // 10px clear of the boxes
    fireEvent.click(screen.getByRole("button", { name: /^Most days:/ }));
    expect(top("offdays-callout")).toBe("92px"); // 8px clear of the bar
  });

  /** Severe pain and a lump on both sides of `n` places. */
  const placesOf = (n: number): ShotEntry[] =>
    ["deltoid", "glute", "stomach", "thigh"].slice(0, n).flatMap((injectionSite, i) =>
      ["left", "right"].map((injectionSitePosition, j) => ({
        id: `${i}${j}`,
        date: `2026-11-${10 + i * 2 + j}`,
        injectionSite,
        injectionSitePosition,
        pain: "severe" as const,
        afterLump: true,
      })),
    );
  /** The callout, which is always the only one, and what comes just after its
   *  room: the line of boxes it is about. */
  const openPin = () => {
    const pins = [...document.querySelectorAll<HTMLElement>(".pin")];
    expect(pins).toHaveLength(1);
    const lane = pins[0].closest<HTMLElement>(".pin__lane")!;
    return { pin: pins[0], lane, line: lane.nextElementSibling as HTMLElement };
  };

  // Alec, 2026-12-25: a tap on the lower chart hid its summary, and one on the
  // upper chart didn't. Every line of boxes has its own room for a callout, so
  // none ever covers a summary, a key or another line's bars.
  it.each([
    [1, 2],
    [4, 4],
  ])("gives each line of boxes its own room for a callout (%i places)", (count, lines) => {
    const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    onTestFinished(() => spy.mockRestore());
    render(<Harness shots={placesOf(count)} />);
    const drawn = [...document.querySelectorAll<HTMLElement>(".sitebars--places")];
    expect(drawn).toHaveLength(lines);
    for (const line of drawn) {
      fireEvent.click(within(line).getAllByRole("button")[0]);
      expect(openPin().line).toBe(line);
    }
    // One hint per chart, not one per line.
    const card = drawn[0].closest("section") as HTMLElement;
    expect(within(card).getAllByText("Tap a bar to see the number of shots.")).toHaveLength(2);
    for (const hidden of card.querySelectorAll<HTMLElement>(".trends__headline, .trends__key")) {
      expect(hidden).toBeVisible();
      expect(hidden.style.opacity).toBe("");
    }
  });

  it("rests a shot site callout just above the boxes it is about, within its own room", () => {
    configure({ reactStrictMode: false });
    onTestFinished(() => {
      configure({ reactStrictMode: true });
      vi.restoreAllMocks();
    });
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
    // Each line's room starts 60px above its boxes.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const at = (y: number, h: number) =>
          ({ top: y, bottom: y + h, height: h, left: 0, right: 300, width: 300 }) as DOMRect;
        const all = [...document.querySelectorAll(".sitebars--places")];
        const line = this.closest(".sitebars--places");
        if (line) return at(100 + 200 * all.indexOf(line), 50);
        if (this.matches(".pin__lane") && this.nextElementSibling?.matches(".sitebars--places"))
          return at(40 + 200 * all.indexOf(this.nextElementSibling), 60);
        return at(0, 50);
      },
    );
    render(<Harness shots={placesOf(4)} />);
    for (const line of document.querySelectorAll<HTMLElement>(".sitebars--places")) {
      fireEvent.click(within(line).getAllByRole("button")[1]);
      expect(openPin().pin.style.top).toBe("50px"); // 10px clear of the boxes, at 60
    }
  });

  // A keyboard changes the range without the tap that would close the callout.
  it.each([
    ["keeps the callout by a chart a new range leaves one question", { afterLump: undefined }, true],
    // The lower chart is outlines now. What was said about it goes, and the
    // upper chart isn't left marked for no reason.
    [
      "takes the callout and both marks away with a chart a new range empties",
      { afterLump: undefined, afterSoreness: undefined },
      false,
    ],
  ])("%s", (_, answers, stays) => {
    const old = sited.map((s, i) => ({
      ...s,
      id: `old${i}`,
      date: `2026-0${7 + (i % 2)}-1${i}`,
      pain: "severe" as const,
      afterLump: true,
    }));
    const recent = sited.map((s) => ({ ...s, pain: "severe" as const, ...answers }));
    render(<Harness shots={[...old, ...recent]} />);
    const lower = () => document.querySelectorAll<HTMLElement>(".sitebars--places")[1];
    fireEvent.click(within(lower()).getByRole("button", { name: /^Right glute:.*lump/ }));
    fireEvent.click(screen.getByRole("button", { name: "3 months" }));
    expect(screen.queryByRole("button", { name: /^Right glute:.*lump/ })).toBeNull();
    if (stays) {
      expect(openPin().line).toBe(lower());
      expect(openPin().pin).not.toHaveTextContent(/lump/);
    } else {
      expect(document.querySelector(".pin")).toBeNull();
      expect(document.querySelector(".is-linked, .is-selected")).toBeNull();
    }
  });

  it("keeps a bar chart's hint while the callout sits clear of it", () => {
    render(<Harness shots={yearOfShots} />);
    const bar = screen.getByRole("button", { name: /^Right before: 1 of 2 shots/ });
    fireEvent.click(bar);
    const card = bar.closest("section") as HTMLElement;
    const lane = within(card).getByTestId("offdays-callout");
    expect(lane.querySelector(".pin")!.textContent).toBe("Right before: 1 of 2 shots.");
    // jsdom lays nothing out, so nothing overlaps: the hint stays visible.
    expect(within(card).getByText("Tap a bar to see the number of shots.")).toBeVisible();
  });

  it("keeps the hint when the placed callout lands beside it or below it", () => {
    const real = Element.prototype.getBoundingClientRect;
    const rect = (l: number, t: number, w: number, h: number) =>
      ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t, toJSON: () => ({}) }) as DOMRect;
    for (const box of [rect(260, 0, 100, 20), rect(0, 24, 160, 30)]) {
      Element.prototype.getBoundingClientRect = function (this: Element) {
        if (this.classList.contains("trends__hint")) return rect(0, 0, 250, 20);
        if (this.classList.contains("pin__box")) return box;
        return real.call(this);
      };
      try {
        const { unmount } = render(<Harness shots={yearOfShots} />);
        const bar = screen.getByRole("button", { name: /^Right before: 1 of 2 shots/ });
        fireEvent.click(bar);
        const card = bar.closest("section") as HTMLElement;
        expect(within(card).getByText("Tap a bar to see the number of shots.")).toBeVisible();
        unmount();
      } finally {
        Element.prototype.getBoundingClientRect = real;
      }
    }
  });

  it("hides a bar chart's hint only when the placed callout really covers it", () => {
    const real = Element.prototype.getBoundingClientRect;
    const rect = (l: number, t: number, w: number, h: number) =>
      ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t, toJSON: () => ({}) }) as DOMRect;
    // The callout box lands on top of the hint, as it does above a tall bar.
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.classList.contains("trends__hint")) return rect(0, 0, 250, 20);
      if (this.classList.contains("pin__box")) return rect(40, 4, 160, 30);
      return real.call(this);
    };
    try {
      render(<Harness shots={yearOfShots} />);
      const bar = screen.getByRole("button", { name: /^Right before: 1 of 2 shots/ });
      fireEvent.click(bar);
      const card = bar.closest("section") as HTMLElement;
      expect(within(card).getByText("Tap a bar to see the number of shots.")).not.toBeVisible();
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
  });
});

describe("TrendsView — line chart lanes fit their longest callout", () => {
  // A callout that wraps to three lines on a narrow phone must not spill onto
  // the dots, and the plot must not move under a finger mid-drag, so each
  // line chart's lane is sized before any pick from every callout it can show.
  const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest(".pin__measure") && this.classList.contains("pin__box") ? 60 : 0;
      },
    });
    return () => Object.defineProperty(HTMLElement.prototype, "offsetHeight", desc);
  });

  for (const id of ["timing-callout", "dose-callout"]) {
    it(`${id}: lane is taller than the callout, and the same height once one is picked`, () => {
      const shots = yearOfShots.map((s, i) => ({ ...s, doseMg: 50 + (i % 2) * 10 }));
      render(<Harness shots={shots} />);
      const lane = screen.getByTestId(id);
      const before = parseFloat(lane.style.height);
      expect(before).toBeGreaterThanOrEqual(64);
      const chart = within(lane.closest("section") as HTMLElement).getByRole("slider");
      fireEvent.keyDown(chart, { key: "End" });
      expect(lane.querySelector(".pin")).not.toBeNull();
      expect(parseFloat(lane.style.height)).toBe(before);
    });
  }
});

describe("TrendsView — a callout is measured at its full width", () => {
  it("is not squeezed by where the last callout sat", () => {
    // A box placed near the right edge can only be as wide as the room left
    // of it, so a longer callout measured there wrapped onto the dots.
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")!;
    let W = 0;
    const natural = (el: HTMLElement) => (/no dose/.test(el.textContent ?? "") ? 100 : 250);
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return Math.min(natural(this), W - (parseFloat(this.style.left) || 0));
      },
    });
    try {
      render(
        <Harness
          shots={[
            { id: "a", date: "2026-11-01", doseMg: 50 },
            { id: "b", date: "2026-12-15", doseMg: 60 },
            { id: "c", date: "2026-12-16" },
          ]}
        />,
      );
      W = Number(doseSlider().getAttribute("width"));
      fireEvent.keyDown(doseSlider(), { key: "End" });
      const pin = () => screen.getByTestId("dose-callout").querySelector<HTMLElement>(".pin")!;
      expect(parseFloat(pin().style.left)).toBeGreaterThan(W - 250);
      fireEvent.keyDown(doseSlider(), { key: "ArrowLeft" });
      expect(pin()).toHaveTextContent("dose was 60");
      expect(parseFloat(pin().style.left)).toBe(W - 250);
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", desc);
    }
  });
});

describe("TrendsView — two shots on one spot", () => {
  const pair = (first: Partial<ShotEntry> = {}, second: Partial<ShotEntry> = {}): ShotEntry[] => [
    { id: "z", date: "2026-12-02", plannedFor: "2026-12-02", doseMg: 50, offDays: "none" },
    { id: "am", date: "2026-12-09", plannedFor: "2026-12-09", time: "09:00", doseMg: 25, offDays: "right-before", ...first },
    { id: "pm", date: "2026-12-09", plannedFor: "2026-12-09", time: "21:00", doseMg: 25, ...second },
  ];
  const day = fmt("2026-12-09");
  const charts = [
    ["timing-callout", slider, "taken on the planned day."],
    ["dose-callout", () => doseSlider(), "25\u00a0mg each."],
  ] as const;
  const rows = (id: string) => within(screen.getByTestId(id)).getAllByRole("button");

  it.each(charts)("%s: lists both, whichever is picked, and each opens its own shot", (id, chart, says) => {
    render(<Harness shots={pair()} />);
    for (const [back, row] of [[0, 0], [1, 1]] as const) {
      fireEvent.keyDown(chart(), { key: "End" });
      if (back) fireEvent.keyDown(chart(), { key: "ArrowLeft" });
      const lane = screen.getByTestId(id);
      expect(lane.querySelector(".pin__box")).toHaveTextContent(`${day}: 2 shots, ${says.replace("\u00a0", " ")}`);
      expect(within(lane).getByText(`${day}:`).tagName).toBe("STRONG");
      expect(rows(id)).toHaveLength(2);
      for (const b of rows(id)) expect(b).toHaveAccessibleName(/See this shot$/);
      fireEvent.click(rows(id)[row]);
      const dialog = screen.getByRole("dialog", { name: `Shot on ${day}` });
      expect(dialog).toHaveTextContent(formatTimeForDisplay(["09:00", "21:00"][row]));
      cleanup();
      render(<Harness shots={pair()} />);
    }
  });

  it.each(charts)("%s: a screen reader hears that there are two, and which is picked", (_, chart, says) => {
    render(<Harness shots={pair()} />);
    for (const [key, time] of [["End", "21:00"], ["ArrowLeft", "09:00"]]) {
      fireEvent.keyDown(chart(), { key });
      expect(chart().getAttribute("aria-valuetext")).toContain(
        `${day}: 2 shots, ${says} ${formatTimeForDisplay(time)}`,
      );
    }
  });

  it.each(charts)("%s: focus comes back to the row that opened the shot", async (id, chart) => {
    render(<Harness shots={pair()} />);
    fireEvent.keyDown(chart(), { key: "End" });
    const row = rows(id)[1];
    row.focus();
    fireEvent.click(row);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    await expectFocusSettled("closing a shot opened from a two-shot callout");
    expect(row).toHaveFocus();
  });

  // Bleeding and cramping draw a day's shots on one spot too, with a rhythm or
  // without, so they list both like the charts above (Alec, 2026-12-25).
  it.each([
    ["bleeding", weekly],
    ["cramping", weekly],
    ["bleeding", { scheduleMode: "none" }],
    ["cramping", { scheduleMode: "none" }],
  ] as const)("%s: lists both shots, and each opens its own", (field, rhythm) => {
    const chart = () => screen.getByRole("slider", { name: new RegExp(`${field} by shot`, "i") });
    const profile = { ...rhythm, bleedingOn: true, crampingOn: true } as Partial<Profile>;
    // Different days on the timing chart: here the two still share a spot.
    const list = pair({ bleeding: "light", cramping: "mild" }, { plannedFor: "2026-12-08" });
    for (const [back, row] of [[0, 0], [1, 1]] as const) {
      render(<Harness shots={list} profile={profile} />);
      fireEvent.keyDown(chart(), { key: "End" });
      if (back) fireEvent.keyDown(chart(), { key: "ArrowLeft" });
      const id = `${field}-callout`;
      expect(screen.getByTestId(id).querySelector(".pin__box")).toHaveTextContent(`${day}: 2 shots.`);
      expect(rows(id)).toHaveLength(2);
      expect(rows(id)[0]).toHaveTextContent(field === "bleeding" ? "light menstrual bleeding" : "mild cramping");
      expect(rows(id)[1]).toHaveTextContent("wasn't answered");
      // The bar in view stays marked, whichever of the two is picked.
      expect(chart().querySelectorAll(".trends__fieldbar--on")).toHaveLength(1);
      fireEvent.click(rows(id)[row]);
      expect(screen.getByRole("dialog", { name: `Shot on ${day}` })).toHaveTextContent(
        formatTimeForDisplay(["09:00", "21:00"][row]),
      );
      // The row's shot is the picked one, so an edit comes back to it.
      expect(document.querySelector(`[aria-label*="by shot" i][aria-valuenow="${row + 2}"]`)).not.toBeNull();
      cleanup();
    }
  });

  it.each([
    ["the same", "light", "light"],
    ["different", "heavy", "light"],
  ] as const)("draws the marked bar over the day's other one when both answers are %s", (_, first, second) => {
    render(
      <Harness
        shots={pair({ bleeding: first }, { bleeding: second })}
        profile={{ ...weekly, bleedingOn: true }}
      />,
    );
    const chart = screen.getByRole("slider", { name: /bleeding by shot/i });
    for (const key of ["End", "ArrowLeft"]) {
      fireEvent.keyDown(chart, { key });
      // SVG paints in order: the last bar is the one on top.
      const bars = [...chart.querySelectorAll(".trends__fieldbar")];
      expect(bars.map((b) => b.matches(".trends__fieldbar--on"))).toEqual([false, true]);
    }
  });

  it("numbers a day's shots the same on every chart, even with one that has no planned day", () => {
    const [z, am, pm] = pair({ time: undefined, bleeding: "light" }, { time: undefined });
    const unplanned: ShotEntry = { id: "early", date: am.date, doseMg: 40 };
    render(
      <Harness shots={[z, unplanned, am, pm]} profile={{ ...weekly, bleedingOn: true }} />,
    );
    const bleeding = () => screen.getByRole("slider", { name: /bleeding by shot/i });
    for (const [id, chart] of [["timing-callout", slider], ["bleeding-callout", bleeding]] as const) {
      fireEvent.keyDown(chart(), { key: "End" });
      expect(rows(id).map((r) => r.textContent!.split(":")[0])).toEqual(["Second shot", "Third shot"]);
    }
  });

  it("makes room above the bleeding chart for the list, not just for one shot's sentence", () => {
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest(".pin__measure") && this.querySelector("li") ? 90 : 0;
      },
    });
    try {
      render(<Harness shots={pair({ bleeding: "light" })} profile={{ ...weekly, bleedingOn: true }} />);
      expect(parseFloat(screen.getByTestId("bleeding-callout").style.height)).toBeGreaterThanOrEqual(94);
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", desc);
    }
  });

  it("keeps the usual callout when the two shots sit on different spots", () => {
    render(<Harness shots={pair({}, { doseMg: 40, plannedFor: "2026-12-08" })} />);
    for (const [id, chart] of charts) {
      fireEvent.keyDown(chart(), { key: "End" });
      expect(rows(id)).toHaveLength(1);
      fireEvent.pointerDown(document.body);
    }
  });

  it("picks the same-day dot you tap on the timing chart", () => {
    render(<Harness shots={pair({}, { plannedFor: "2026-12-08" })} />);
    const s = slider();
    const width = Number(s.querySelector("svg")!.getAttribute("width"));
    vi.spyOn(s, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 100, right: width, bottom: 270, width, height: 170, x: 0, y: 100, toJSON: () => ({}),
    });
    const spots = ["1", "0"].map((back) => {
      fireEvent.keyDown(s, { key: "End" });
      if (back === "1") fireEvent.keyDown(s, { key: "ArrowLeft" });
      const on = s.querySelector(".trends__dot--on")!;
      return { now: s.getAttribute("aria-valuenow"), ...middle(on) };
    });
    expect(spots.map((p) => p.now)).toEqual(["2", "3"]);
    for (const { now, x, y } of [...spots, spots[0]]) {
      fireEvent.pointerDown(s, { clientX: x, clientY: 100 + y, pointerId: 1 });
      fireEvent.pointerUp(s, { pointerId: 1 });
      expect(s).toHaveAttribute("aria-valuenow", now);
    }
  });

  it("picks the day's first shot from the bleeding chart, the one its question asks", () => {
    render(
      <Harness
        shots={pair({ bleeding: "light" }, { plannedFor: "2026-12-16" })}
        profile={{ ...weekly, bleedingOn: true }}
      />,
    );
    const s = screen.getByRole("slider", { name: /bleeding by shot/i });
    const width = Number(s.getAttribute("width"));
    vi.spyOn(s, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 100, right: width, bottom: 168, width, height: 68, x: 0, y: 100, toJSON: () => ({}),
    });
    fireEvent.keyDown(s, { key: "End" });
    const x = Number(s.querySelector(".trends__cursor")!.getAttribute("x1"));
    for (const clientY of [105, 160]) {
      fireEvent.pointerDown(s, { clientX: x, clientY, pointerId: 1 });
      expect(s).toHaveAttribute("aria-valuenow", "2");
      expect(s.getAttribute("aria-valuetext")).toBe(`${day}: 2 shots. ${formatTimeForDisplay("09:00")}: light menstrual bleeding.`);
    }
  });

  it.each([
    ["by time", {}, {}, formatTimeForDisplay("09:00"), formatTimeForDisplay("21:00")],
    ["by order, without times", { time: undefined }, { time: undefined }, "First shot", "Second shot"],
  ])("says which of a day's two shots is picked on the bleeding chart, %s", (_, one, two, first, second) => {
    const answers = pair({ ...one, bleeding: "light" }, { ...two, bleeding: "light" });
    render(<Harness shots={answers} profile={{ ...weekly, bleedingOn: true }} />);
    const s = screen.getByRole("slider", { name: /bleeding by shot/i });
    for (const [key, name] of [["End", second], ["ArrowLeft", first]]) {
      fireEvent.keyDown(s, { key });
      expect(s).toHaveAttribute("aria-valuetext", `${day}: 2 shots. ${name}: light menstrual bleeding.`);
    }
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s.getAttribute("aria-valuetext")).not.toContain("2 shots");
  });

  // The day's two bars are drawn on one spot, so a tap has to answer for the
  // one you can see. A morning shot can be added after the evening's was
  // answered.
  it.each([
    ["the second, when only it was answered", {}, { bleeding: "heavy" }, "3", "heavy menstrual bleeding."],
    ["the second, when its bar is taller", { bleeding: "none" }, { bleeding: "light" }, "3", "light menstrual bleeding."],
    ["the first, when neither was answered", {}, {}, "2", "spotting or menstrual bleeding wasn't answered."],
  ] as const)("picks the bar you can see on a day with two shots: %s", (_, first, second, now, says) => {
    const [z, ...day2] = pair(first, second);
    render(
      <Harness shots={[{ ...z, bleeding: "none" }, ...day2]} profile={{ ...weekly, bleedingOn: true }} />,
    );
    const s = screen.getByRole("slider", { name: /bleeding by shot/i });
    const width = Number(s.getAttribute("width"));
    vi.spyOn(s, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: width, bottom: 68, width, height: 68, x: 0, y: 0, toJSON: () => ({}),
    });
    fireEvent.pointerDown(s, { clientX: width, clientY: 40, pointerId: 1 });
    expect(s).toHaveAttribute("aria-valuenow", now);
    expect(s).toHaveAttribute("aria-valuetext", `${day}: 2 shots. ${formatTimeForDisplay(now === "2" ? "09:00" : "21:00")}: ${says}`);
  });

  it.each(charts)("%s: opening a row picks that shot, so an edit comes back to it", (id, chart) => {
    const onEditShot = vi.fn();
    render(<Harness shots={pair()} onEditShot={onEditShot} />);
    fireEvent.keyDown(chart(), { key: "End" });
    fireEvent.keyDown(chart(), { key: "ArrowLeft" });
    expect(chart()).toHaveAttribute("aria-valuenow", "2");
    fireEvent.click(rows(id)[1]);
    expect(chart()).toHaveAttribute("aria-valuenow", "3");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Edit/ }));
    // The edit can split the two shots up and take the row away, so focus goes
    // back to the chart, which stays.
    expect(onEditShot.mock.lastCall?.[0]).toMatchObject({ id: "pm" });
    expect(onEditShot.mock.lastCall?.[2]).toBe(chart());
  });

  it.each([
    ["nothing picked", null],
    ["the first picked", 1],
    ["the second picked", 0],
  ])("keeps the answered dot on top of the unanswered one (%s)", (_, back) => {
    render(<Harness shots={pair()} />);
    const s = slider();
    if (back !== null) fireEvent.keyDown(s, { key: "End" });
    if (back) fireEvent.keyDown(s, { key: "ArrowLeft" });
    const dots = [...s.querySelectorAll(".trends__dot")];
    const x = dots.map((d) => middle(d).x);
    const spot = x.find((v) => x.filter((o) => o === v).length === 2);
    const stacked = dots.filter((d) => middle(d).x === spot);
    expect(stacked).toHaveLength(2);
    // SVG paints in document order, so the last one is what you see.
    expect(stacked[1]).toHaveAttribute("fill", "var(--felt-off)");
    expect(s.querySelectorAll(".trends__dot--on")).toHaveLength(back === null ? 0 : 1);
    if (back !== null) expect(stacked[1]).toHaveClass("trends__dot--on");
  });

  it.each(charts)("%s: makes room for the list before anything is picked", (id) => {
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest(".pin__measure") && this.querySelector("li") ? 90 : 0;
      },
    });
    try {
      render(<Harness shots={pair()} />);
      expect(parseFloat(screen.getByTestId(id).style.height)).toBeGreaterThanOrEqual(94);
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", desc);
    }
  });
});

describe("TrendsView — callout dismissal keeps focus somewhere useful", () => {
  it("keeps the callout while the shot's sheet is open, so closing it returns focus there", async () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.keyDown(slider(), { key: "End" });
    const see = seeShot();
    see.focus();
    fireEvent.click(see);
    const dialog = screen.getByRole("dialog");
    // A tap anywhere inside the sheet is outside the card, but is not a tap
    // off the chart: the sheet sits over it.
    fireEvent.pointerDown(dialog);
    fireEvent.pointerDown(within(dialog).getAllByRole("button")[0]);
    expect(screen.getByTestId("timing-callout").querySelector(".pin")).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    await expectFocusSettled("closing the sheet opened from a callout");
    expect(screen.getByRole("button", { name: /See this shot$/ })).toHaveFocus();
  });

  it("hands focus to the chart when Escape closes the callout focus was on", () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.keyDown(slider(), { key: "End" });
    const see = seeShot();
    see.focus();
    fireEvent.keyDown(see, { key: "Escape" });
    expect(screen.getByTestId("timing-callout").querySelector(".pin")).toBeNull();
    expect(slider()).toHaveFocus();
  });
});

describe("TrendsView — see this shot", () => {
  const pick = () => {
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" }); // shot b
    fireEvent.click(seeShot());
    return screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-04")}` });
  };

  it("shows answered fields with log-form labels, and blanks as not answered", () => {
    render(<Harness shots={yearOfShots} />);
    const d = pick();
    expect(within(d).getByText("50 mg")).toBeInTheDocument();
    expect(
      within(d).getByText("Taken 2 days later than planned"),
    ).toBeInTheDocument();
    expect(
      within(d).getByText("Any days your mood or energy felt off?"),
    ).toBeInTheDocument();
    expect(within(d).getByText("Right before this shot")).toBeInTheDocument();
    expect(
      within(d).getByRole("button", { name: "Add injection site" }),
    ).toBeInTheDocument();
    expect(
      within(d).getByRole("button", { name: "Add injection pain at the shot site" }),
    ).toBeInTheDocument();
  });

  it("opens the full editor on the tapped field, or at the top for Edit", () => {
    const onEditShot = vi.fn();
    render(<Harness shots={yearOfShots} onEditShot={onEditShot} />);
    let d = pick();
    fireEvent.click(within(d).getByRole("button", { name: "Add injection pain at the shot site" }));
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "b" }),
      "pain",
      // Named, so the editor can hand focus back here: in a browser the
      // editor mounts while #root is inert, and "whatever had focus" is <body>.
      seeShot(),
    );
    // The details sheet steps aside for the editor rather than stacking under it.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // The selection survives the trip, so the same shot is one tap away.
    fireEvent.click(seeShot());
    d = screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-04")}` });
    fireEvent.click(within(d).getByRole("button", { name: "Edit this shot" }));
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "b" }),
      undefined,
      seeShot(),
    );
  });

  it("offers to add soreness only once the shot is old enough to say", () => {
    const withYoung = [
      ...yearOfShots,
      { id: "d", date: "2026-12-16", plannedFor: "2026-12-16" },
    ];
    render(<Harness shots={withYoung} />);
    fireEvent.keyDown(slider(), { key: "End" }); // Dec 16, one day old
    fireEvent.click(seeShot());
    let d = screen.getByRole("dialog");
    expect(
      within(d).queryByRole("button", { name: /Add how long was it sore/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(d).getByRole("button", { name: "Close" }));

    fireEvent.keyDown(slider(), { key: "ArrowLeft" }); // Dec 9, eight days old
    fireEvent.click(seeShot());
    d = screen.getByRole("dialog");
    expect(
      within(d).getByRole("button", { name: /Add how long was it sore/i }),
    ).toBeInTheDocument();
  });

  it("adds soreness from the NEXT shot, which is where it is asked", () => {
    // Soreness is asked when the next shot is logged or edited, and stored on
    // the shot it describes. So Add on Dec 4 opens Dec 9's editor.
    const onEditShot = vi.fn();
    render(<Harness shots={yearOfShots} onEditShot={onEditShot} />);
    fireEvent.keyDown(slider(), { key: "End" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" }); // Dec 4
    fireEvent.click(seeShot());
    const d = screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-04")}` });
    fireEvent.click(
      within(d).getByRole("button", { name: /Add how long was it sore/i }),
    );
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "c" }),
      "soreness",
      seeShot(),
    );
  });

  it("offers no soreness Add on the latest shot: it is asked when you log the next", () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.keyDown(slider(), { key: "End" }); // Dec 9, the latest, 8 days old
    fireEvent.click(seeShot());
    const d = screen.getByRole("dialog");
    expect(
      within(d).queryByRole("button", { name: /Add how long was it sore/i }),
    ).toBeNull();
    expect(
      within(d).queryByRole("button", { name: /Add any lump/i }),
    ).toBeNull();
  });

  it("returns focus to See this shot when closed", async () => {
    render(<Harness shots={yearOfShots} />);
    const d = pick();
    withFocusGuard("closing the shot sheet", () => {
      fireEvent.click(within(d).getByRole("button", { name: "Close" }));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await expectFocusSettled("after the shot sheet closes");
    expect(seeShot()).toHaveFocus();
  });
});

/* ------------------------------------------------------- PR 2: sites, dose */

const sited: ShotEntry[] = [
  { id: "r1", siteBleed: "drop", date: "2026-11-04", injectionSitePosition: "right", injectionSite: "glute", pain: "severe", afterSoreness: "week-plus", afterLump: false, doseMg: 50 },
  { id: "l1", siteBleed: "more", date: "2026-11-11", injectionSitePosition: "left", injectionSite: "glute", pain: "mild", afterSoreness: "none", afterLump: true, doseMg: 50 },
  { id: "r2", siteBleed: "none", date: "2026-11-18", injectionSitePosition: "right", injectionSite: "glute", pain: "moderate", afterSoreness: "several-days", afterLump: false },
  { id: "l2", siteBleed: "drop", date: "2026-11-25", injectionSitePosition: "left", injectionSite: "glute", pain: "none", afterSoreness: "day-or-two", afterLump: true, doseMg: 60 },
  { id: "r3", siteBleed: "none", date: "2026-12-02", injectionSitePosition: "right", injectionSite: "glute", pain: "none", doseMg: 60 },
];

const doseSlider = () => screen.getByRole("slider", { name: /dose/i });

describe("TrendsView — shot sites", () => {
  it("has no rotation grid: the last shot site lives on Home instead", () => {
    render(<Harness shots={sited} />);
    expect(screen.queryByRole("slider", { name: /shot sites/i })).toBeNull();
    expect(screen.queryByText(/newest on the right/)).toBeNull();
    expect(screen.queryByText(/last shot/i)).toBeNull();
  });

  it("compares shot sites in two charts, each led by its own sentence", () => {
    render(<Harness shots={sited} />);
    expect(
      screen.getByText(
        "Pain was most common in your right glute, and bleeding more than a drop in your left glute.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Lumps were most common in your left glute, and soreness in your right glute.",
      ),
    ).toBeInTheDocument();
    for (const k of ["Moderate/severe pain", "Bled more than a drop", "Lump", "Sore for days"]) {
      expect(screen.getAllByText(k).length).toBeGreaterThan(0);
    }
    // The scale's ends say what is counted, not a bare "All" and "None".
    const card = screen.getByText(/most common in your right glute/).closest("section") as HTMLElement;
    for (const t of ["All shots", "Half", "No shots"]) expect(within(card).getAllByText(t)).toHaveLength(2);
    // The sides sit in a box named for the place. No counts under them: the
    // callout says those (Alec, 2026-12-23).
    const places = within(card).getAllByText("Glute").map((n) => n.parentElement!);
    expect(places).toHaveLength(2);
    for (const place of places) {
      expect([...place.querySelectorAll(".sitebars__label")].map((l) => l.textContent)).toEqual([
        "Left",
        "Right",
      ]);
    }
    expect(within(card).queryByText(/^\d+ shots?$/)).toBeNull();
    expect(within(card).getAllByText("Tap a bar to see the number of shots.")).toHaveLength(2);
    // Each button names what its own chart shows, so nothing is said twice.
    const group = within(card).getByRole("button", {
      name: "Right glute: 2 of 3 shots had moderate or severe pain. No shots bled more than a drop.",
    });
    const below = within(card).getByRole("button", {
      name: "Right glute: 2 of 2 shots were sore for days. No shots left a lump.",
    });
    // A tap says what its own chart shows, and lightly marks the same site in
    // the other (Alec, 2026-12-25).
    for (const [tapped, other] of [[below, group], [group, below]]) {
      fireEvent.click(tapped);
      expect(tapped).toHaveAttribute("aria-pressed", "true");
      expect(tapped).toHaveClass("is-selected");
      expect(other).toHaveAttribute("aria-pressed", "false");
      expect(other).toHaveClass("is-linked");
      expect(card.querySelectorAll(".is-linked")).toHaveLength(1);
      expect(other.querySelector(".sitebars__bar.is-selected")).toBeNull();
      expect(card.querySelectorAll(".pin")).toHaveLength(1);
      expect(card.querySelector(".pin")!.textContent).toBe(tapped.getAttribute("aria-label"));
    }
    const callout = within(card).getByTestId("pain-bled-callout").querySelector(".pin") as HTMLElement;
    // Led like every other chart's callout: capitalized, and bold.
    expect(within(callout).getByText("Right glute:").tagName).toBe("STRONG");
    // Tapping it again keeps it: only a tap off the chart closes a callout.
    fireEvent.click(group);
    expect(group).toHaveAttribute("aria-pressed", "true");
  });

  it("sets shots with no position apart, by name", () => {
    render(
      <Harness
        shots={[...sited, { id: "g", date: "2026-12-09", injectionSite: "glute", pain: "none" }]}
      />,
    );
    const bare = screen.getByRole("button", { name: /^Glute with no position: .*pain/ });
    expect(bare.querySelector(".sitebars__label")).toHaveTextContent("No position");
    fireEvent.click(bare);
    expect(
      within(screen.getByTestId("pain-bled-callout")).getByText("Glute with no position:").tagName,
    ).toBe("STRONG");
  });

  it("says None where every answer was no, and only there", () => {
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-11-04", injectionSite: "thigh", pain: "mild", afterLump: false },
          { id: "b", date: "2026-11-11", injectionSite: "glute", pain: "severe", afterLump: false },
          // Nothing answered here, which is not the same as no.
          { id: "c", date: "2026-11-18", injectionSite: "stomach" },
        ]}
      />,
    );
    const none = (name: RegExp) =>
      screen.getByRole("button", { name }).querySelector(".sitebars__none");
    expect(none(/^Thigh: .*pain/)).toHaveTextContent("None");
    expect(none(/^Glute: .*pain/)).toBeNull();
    expect(none(/^Stomach: .*pain/)).toBeNull();
    // Per chart: the glute had pain, but no lumps.
    expect(none(/^Glute: .*lump/)).toHaveTextContent("None");
    expect(none(/^Stomach: no answers yet/)).toBeNull();
  });

  it("draws no bar for a measure a site never answered", () => {
    const partial: ShotEntry[] = [
      { id: "a", date: "2026-11-04", injectionSite: "thigh", afterLump: true },
      { id: "b", date: "2026-11-11", injectionSite: "glute", pain: "severe" },
    ];
    render(<Harness shots={partial} />);
    // Soreness and bleeding nobody answered are not columns, so aren't named.
    // Every shot site is in both charts, blank where it has no answers.
    const bars = (name: string) =>
      [...screen.getByRole("button", { name }).querySelectorAll(".sitebars__bar")].map((b) =>
        b.classList.contains("is-empty"),
      );
    expect(bars("Glute: 1 of 1 shot had moderate or severe pain.")).toEqual([false]);
    expect(bars("Thigh: no answer for pain.")).toEqual([true]);
    // The latest shot, so its lump question comes with the next one.
    expect(bars("Glute: no answers yet.")).toEqual([true]);
    expect(bars("Thigh: 1 of 1 shot left a lump.")).toEqual([false]);
  });

  it("works without a site: plain counts and a hint to add the site", () => {
    const noSite: ShotEntry[] = [
      { id: "a", date: "2026-11-04", pain: "severe", afterLump: false },
      { id: "b", date: "2026-11-11", pain: "none", afterLump: true },
    ];
    render(<Harness shots={noSite} />);
    expect(screen.getByText("1 of 2 shots had moderate or severe pain.")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 shots left a lump.")).toBeInTheDocument();
    // Soreness was never answered, so the hint asks for it as well as the site.
    expect(
      screen.getByText(
        "Add the shot site and answer the shot site bleeding and soreness questions when you log a shot to see charts comparing pain, bleeding, lumps and soreness at each shot site.",
      ),
    ).toBeInTheDocument();
  });

  it("asks only for the site when every site question has an answer", () => {
    const noSite: ShotEntry[] = [
      { id: "a", date: "2026-11-04", pain: "severe", siteBleed: "drop", afterLump: false, afterSoreness: "none" },
    ];
    render(<Harness shots={noSite} />);
    expect(
      screen.getByText(
        "Add the shot site when you log a shot to see charts comparing pain, bleeding, lumps and soreness at each shot site.",
      ),
    ).toBeInTheDocument();
  });

  it("names every missing site question in one hint", () => {
    render(<Harness shots={sited.map((s) => ({ ...s, siteBleed: undefined, afterSoreness: undefined }))} />);
    expect(
      screen.getByText(
        "Answer the shot site bleeding and soreness questions when you log a shot to see bleeding and soreness at each shot site too.",
      ),
    ).toBeInTheDocument();
  });

  // Each chart keeps its place when it has nothing to draw, says so itself,
  // and lists the same shot sites as the chart beside it (Alec, 2026-12-25).
  it.each([
    [
      "pain or bleeding",
      { pain: undefined, siteBleed: undefined },
      "A chart comparing pain and bleeding at each shot site appears here once you answer the injection pain or shot site bleeding questions when you log a shot.",
      ["Moderate/severe pain", "Bled more than a drop"],
      true,
    ],
    [
      "lumps or soreness",
      { afterLump: undefined, afterSoreness: undefined },
      "A chart comparing lumps and soreness at each shot site appears here once you answer the lump or soreness questions when you log a shot.",
      ["Lump", "Sore for days"],
      false,
    ],
  ] as const)("outlines the chart for %s nobody answered, in its own place", (_, blank, sentence, key, first) => {
    render(<Harness shots={sited.map((s) => ({ ...s, ...blank }))} />);
    const said = screen.getByText(sentence);
    const card = said.closest("section") as HTMLElement;
    const outline = within(card).getByTestId("empty-chart");
    for (const k of key) expect(within(outline).getByText(k)).toBeInTheDocument();
    for (const side of ["Left", "Right"]) expect(within(outline).getByText(side)).toBeInTheDocument();
    const drawn = within(card).getAllByRole("button")[0];
    const follows = Boolean(said.compareDocumentPosition(drawn) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows).toBe(first);
    // It has said so already: no second hint for the same questions.
    expect(screen.queryByText(/at each shot site too/)).toBeNull();
  });

  it.each([
    ["bleeding", { siteBleed: undefined }, "shot site bleeding"],
    ["pain", { pain: undefined }, "injection pain"],
  ])("draws the other bar and asks for %s when only that is missing", (noun, blank, question) => {
    render(<Harness shots={sited.map((s) => ({ ...s, ...blank }))} />);
    const [bar] = screen.getAllByRole("button", { name: /^Left glute:/ });
    const card = bar.closest("section") as HTMLElement;
    expect(within(card).queryByTestId("empty-chart")).toBeNull();
    expect(
      within(card).getByText(
        `Answer the ${question} question when you log a shot to see ${noun} at each shot site too.`,
      ),
    ).toBeInTheDocument();
    expect(bar.querySelectorAll(".sitebars__bar")).toHaveLength(1);
  });

  // Alec compares a shot site straight down, so its column must be the same in
  // both charts, whichever lines a narrow phone splits them over.
  // All of the first chart comes before any of the second (Alec, 2026-12-25).
  it("keeps each chart whole, with the same shot sites in the same columns of both", () => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(280);
    try {
      const places = ["glute", "stomach", "thigh", "arm"].flatMap((injectionSite, i) =>
        ["left", "right"].map(
          (injectionSitePosition, j): ShotEntry => ({
            id: `${i}${j}`,
            date: `2026-11-${10 + i * 2 + j}`,
            injectionSite,
            injectionSitePosition,
            // Only some sites answered each question.
            ...(i % 2 ? { pain: "severe" } : { afterLump: true }),
          }),
        ),
      );
      const { container } = render(<Harness shots={places} />);
      const drawn = [...container.querySelectorAll<HTMLElement>("[data-chart]")];
      expect(drawn.map((l) => l.dataset.chart)).toEqual([
        "pain-bled", "pain-bled", "lump-sore", "lump-sore",
      ]);
      const [top, bottom] = [drawn.slice(0, 2), drawn.slice(2)].map((chart) =>
        chart.map((l) => [
          l.querySelector<HTMLElement>(".sitebars__plot")!.style.gridTemplateColumns,
          l.textContent!.replace(/None/g, ""),
        ]),
      );
      expect(bottom).toEqual(top);
    } finally {
      width.mockRestore();
    }
  });

  // Four places split three and one left the last looking like a mistake
  // (Alec, 2026-12-25).
  it.each([
    [2, 300, [2]],
    [3, 300, [3]],
    [4, 300, [2, 2]],
    [5, 300, [3, 2]],
    [7, 300, [3, 2, 2]],
    [4, 700, [4]],
    [3, 260, [2, 1]],
  ])("splits %i places evenly over the lines a %ipx card needs", (count, width, expected) => {
    const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    onTestFinished(() => spy.mockRestore());
    const names = ["arm", "deltoid", "glute", "hip", "leg", "stomach", "thigh"].slice(0, count);
    const { container } = render(
      <Harness
        shots={names.flatMap((injectionSite, i) =>
          ["left", "right"].map((injectionSitePosition, j) => ({
            id: `${i}${j}`,
            date: `2026-11-${10 + i * 2 + j}`,
            injectionSite,
            injectionSitePosition,
            pain: "severe" as const,
            afterLump: true,
          })),
        )}
      />,
    );
    const lines = [...container.querySelectorAll('[data-chart="pain-bled"]')].map((l) =>
      [...l.querySelectorAll(".sitebars__name")].map((n) => n.textContent!.toLowerCase()),
    );
    expect(lines.map((l) => l.length)).toEqual(expected);
    expect(lines.flat()).toEqual(names);
  });

  // Counted in boxes: a wide one must not balance three narrow ones.
  it.each([
    [["arm:l", "hip:l", "stomach:l", "thigh:lr-"], [2, 2]],
    [["glute:lr-", "stomach:lr", "thigh:lr"], [2, 1]],
  ])("splits places of different widths evenly too: %j", (places, expected) => {
    const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    onTestFinished(() => spy.mockRestore());
    const sides: Record<string, string | undefined> = { l: "left", r: "right" };
    const { container } = render(
      <Harness
        shots={places.flatMap((p, i) => {
          const [injectionSite, columns] = p.split(":");
          return [...columns].map((c, j) => ({
            id: `${i}${j}`,
            date: `2026-11-${10 + i * 3 + j}`,
            injectionSite,
            injectionSitePosition: sides[c],
            pain: "severe" as const,
          }));
        })}
      />,
    );
    expect(
      [...container.querySelectorAll('[data-chart="pain-bled"]')].map(
        (l) => l.querySelectorAll(".sitebars__name").length,
      ),
    ).toEqual(expected);
  });

  it("has no site hint when every site question has an answer", () => {
    render(<Harness shots={sited} />);
    expect(screen.queryByText(/at each shot site too/)).toBeNull();
  });

  it("names the questions to answer when shots have a site but none of them were answered", () => {
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-12-01", injectionSite: "thigh" },
          { id: "b", date: "2026-12-08", injectionSite: "thigh" },
        ]}
        profile={notTracking}
      />,
    );
    expect(
      screen.getByText(
        "Charts comparing pain, bleeding, lumps and soreness at each shot site appear here once you answer the injection pain, shot site bleeding, lump or soreness questions when you log a shot.",
      ),
    ).toBeInTheDocument();
  });

  it("says what the site chart will draw when nothing it uses has been answered", () => {
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-12-01" },
          { id: "b", date: "2026-12-08" },
        ]}
        profile={notTracking}
      />,
    );
    expect(
      screen.getByText(
        "Charts comparing pain, bleeding, lumps and soreness at each shot site appear here once you add the shot site and answer those questions when you log a shot.",
      ),
    ).toBeInTheDocument();
  });

  // The log sheet asks about soreness and a lump on the NEXT shot, so nothing
  // may ask for them before that question could have been on screen.
  describe("before lumps and soreness could be logged (Alec, 2026-12-24)", () => {
    const thigh = (id: string, date: string, more: Partial<ShotEntry> = {}): ShotEntry => ({
      id,
      date,
      injectionSite: "thigh",
      ...more,
    });

    it("never names lumps or soreness on the first shot", () => {
      render(<Harness shots={[thigh("a", "2026-12-01", { pain: "mild" })]} />);
      expect(screen.getByText("No shots had moderate or severe pain.")).toBeInTheDocument();
      expect(screen.queryByText(/lump|soreness/i)).toBeNull();
    });

    it("asks once a second shot could have answered them", () => {
      render(
        <Harness
          shots={[thigh("a", "2026-12-01", { pain: "mild" }), thigh("b", "2026-12-08")]}
        />,
      );
      expect(
        screen.getByText(
          "A chart comparing lumps and soreness at each shot site appears here once you answer the lump or soreness questions when you log a shot.",
        ),
      ).toBeInTheDocument();
    });

    it.each([
      ["the same day", "2026-12-01"],
      ["too soon after to ask", "2026-12-03"],
    ])("doesn't ask when the second shot was %s", (_, date) => {
      render(<Harness shots={[thigh("a", "2026-12-01", { pain: "mild" }), thigh("b", date)]} />);
      expect(screen.queryByText(/lump|soreness/i)).toBeNull();
    });

    it("doesn't ask when the only shot they could describe has no site", () => {
      render(
        <Harness
          shots={[
            { id: "a", date: "2026-12-01", afterLump: true, afterSoreness: "none" },
            thigh("b", "2026-12-08", { pain: "mild" }),
          ]}
        />,
      );
      expect(screen.queryByText(/lump|soreness/i)).toBeNull();
    });

    it("still asks for pain and bleeding, which the first shot can answer", () => {
      render(<Harness shots={[thigh("a", "2026-12-01")]} />);
      expect(
        screen.getByText(
          "A chart comparing pain and bleeding at each shot site appears here once you answer the injection pain or shot site bleeding questions when you log a shot.",
        ),
      ).toBeInTheDocument();
      // The outline and its key show the same measures as the sentence.
      expect(screen.getByText("Moderate/severe pain")).toBeInTheDocument();
      expect(screen.getByText("Bled more than a drop")).toBeInTheDocument();
      expect(screen.queryByText(/^Lump$|^Sore for days$/)).toBeNull();
    });

    it("asks a first shot with nothing on it for the site, pain and bleeding", () => {
      render(<Harness shots={[{ id: "a", date: "2026-12-01" }]} />);
      expect(
        screen.getByText(
          "A chart comparing pain and bleeding at each shot site appears here once you add the shot site and answer those questions when you log a shot.",
        ),
      ).toBeInTheDocument();
    });

    it("asks a first shot with only pain for the site and bleeding", () => {
      render(<Harness shots={[{ id: "a", date: "2026-12-01", pain: "mild" }]} />);
      expect(
        screen.getByText(
          "Add the shot site and answer the shot site bleeding question when you log a shot to see a chart comparing pain and bleeding at each shot site.",
        ),
      ).toBeInTheDocument();
    });
  });
});

describe("TrendsView — dose", () => {
  it("leads with the current dose and the latest change", () => {
    render(<Harness shots={sited} />);
    expect(
      // Testing Library folds the non-breaking spaces into plain ones.
      screen.getByText(`Dose changed from 50 mg to 60 mg on ${fmt("2026-11-25")}.`),
    ).toBeInTheDocument();
  });

  it("is a slider that scrubs every shot, including one with no dose", () => {
    render(<Harness shots={sited} />);
    const s = doseSlider();
    fireEvent.keyDown(s, { key: "End" });
    expect(s).toHaveAttribute("aria-valuetext", `${fmt("2026-12-02")}: dose was 60\u00a0mg.`);
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s).toHaveAttribute("aria-valuetext", `${fmt("2026-11-18")}: no dose entered.`);
    expect(screen.getByTestId("dose-callout").textContent).toMatch(
      new RegExp(`^${fmt("2026-11-18")}: no dose entered\\.`),
    );
  });

  it("breaks the line at a shot with no dose rather than bridging it", () => {
    render(<Harness shots={sited} />);
    const line = doseSlider().querySelector(".dose__line")!;
    // r1-l1, then a break for r2, then l2-r3: two separate runs.
    expect(line.getAttribute("d")!.match(/M/g)).toHaveLength(2);
    expect(doseSlider().querySelectorAll(".dose__gap")).toHaveLength(1);
  });

  it("7: draws no dot per shot, only one on the shot you pick", () => {
    // A dot on every shot crowded a busy line at All.
    render(<Harness shots={sited} />);
    const s = doseSlider();
    expect(s.querySelectorAll(".dose__dot")).toHaveLength(0);
    fireEvent.keyDown(s, { key: "End" });
    expect(s.querySelectorAll(".dose__dot")).toHaveLength(1);
    expect(s.querySelector(".dose__dot")).toHaveClass("trends__dot--on");
  });

  it("7: still marks a dosed shot that has no line to sit on", () => {
    // With dots only on the picked shot, a dosed shot between two undosed ones
    // drew nothing at all: its line is a bare moveto, which paints nothing.
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-11-04", doseMg: 100 },
          { id: "b", date: "2026-11-11" },
          { id: "c", date: "2026-11-18" },
          { id: "d", date: "2026-11-25", doseMg: 50 },
          { id: "e", date: "2026-12-02", doseMg: 60 },
        ]}
      />,
    );
    // "a" stands alone; "d" and "e" are joined by a line, so need no dot.
    expect(doseSlider().querySelectorAll(".dose__dot")).toHaveLength(1);
  });

  it("steps: a dose holds level until the shot that changed it, never a slope", () => {
    render(<Harness shots={sited} />);
    const d = doseSlider().querySelector(".dose__line")!.getAttribute("d")!;
    expect(d).not.toMatch(/L/);
    expect(d).toMatch(/H[\d.]+V[\d.]+/);
  });

  it("draws the chart from the first dosed shot, as a dot, like the other charts", () => {
    render(<Harness shots={[{ id: "a", date: "2026-12-16", doseMg: 72 }]} />);
    expect(screen.getByText("Dose has stayed at 72 mg.")).toBeInTheDocument();
    const s = doseSlider();
    expect(s.querySelectorAll(".dose__dot")).toHaveLength(1);
    expect(s.querySelector(".trends__axis--label")).toHaveTextContent("72 mg");
    fireEvent.keyDown(s, { key: "End" });
    expect(s).toHaveAttribute("aria-valuetext", `${fmt("2026-12-16")}: dose was 72\u00a0mg.`);
  });

  it("draws a level line when every shot has the same dose", () => {
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-11-04", doseMg: 50 },
          { id: "b", date: "2026-11-11", doseMg: 50 },
        ]}
      />,
    );
    expect(screen.getByText("Dose has stayed at 50 mg.")).toBeInTheDocument();
    const [, x0, y0, x1, y1] = doseSlider()
      .querySelector(".dose__line")!
      .getAttribute("d")!
      .match(/^M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)$/)!
      .map(Number);
    expect(x1).toBeGreaterThan(x0);
    expect(y1).toBe(y0);
    // The line shows them, so neither shot needs a dot.
    expect(doseSlider().querySelectorAll(".dose__dot")).toHaveLength(0);
  });

  it("marks a split dose, two equal shots on one day, whose line has no length", () => {
    const pair: ShotEntry[] = [
      { id: "a", date: "2026-12-09", time: "09:00", doseMg: 50 },
      { id: "b", date: "2026-12-09", time: "21:00", doseMg: 50 },
    ];
    const { unmount } = render(<Harness shots={pair} />);
    expect(doseSlider().querySelectorAll(".dose__dot").length).toBeGreaterThan(0);
    unmount();
    // Joined to another day, the line shows them and the dots go.
    render(<Harness shots={[...pair, { id: "c", date: "2026-12-16", doseMg: 50 }]} />);
    expect(doseSlider().querySelectorAll(".dose__dot")).toHaveLength(0);
  });

  it("draws the picked shot over its split-dose twin, never under it", () => {
    // Both dots sit on one spot; a tap picks the first, which the second covered.
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-12-09", time: "09:00", doseMg: 50 },
          { id: "b", date: "2026-12-09", time: "21:00", doseMg: 50 },
        ]}
      />,
    );
    const s = doseSlider();
    fireEvent.keyDown(s, { key: "Home" });
    const dots = [...s.querySelectorAll(".dose__dot")];
    expect(dots).toHaveLength(2);
    // SVG paints in document order, so the last one is on top.
    expect(dots[1]).toHaveClass("trends__dot--on");
    expect(dots[0]).not.toHaveClass("trends__dot--on");
  });

  it.each([
    ["dose first", 50, undefined],
    ["blank first", undefined, 50],
    ["two doses", 40, 60],
  ])("picks the same-day dot you tap, not always the day's first shot (%s)", (_, first, second) => {
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-12-09", time: "09:00", doseMg: first },
          { id: "b", date: "2026-12-09", time: "21:00", doseMg: second },
          { id: "c", date: "2026-12-16", doseMg: 50 },
        ]}
      />,
    );
    const s = doseSlider();
    const width = Number(s.getAttribute("width"));
    const height = Number(s.getAttribute("height"));
    vi.spyOn(s, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 100, right: width, bottom: 100 + height, width, height, x: 0, y: 100, toJSON: () => ({}),
    });
    const says = (mg: number | undefined) =>
      `${fmt("2026-12-09")}: ${mg === undefined ? "no dose entered" : `dose was ${mg}\u00a0mg`}.`;
    // Where each shot is drawn, read off the chart: pick it by keyboard first.
    const spots = [first, second].map((mg, i) => {
      fireEvent.keyDown(s, { key: "Home" });
      if (i) fireEvent.keyDown(s, { key: "ArrowRight" });
      expect(s).toHaveAttribute("aria-valuetext", says(mg));
      const on = s.querySelector(".trends__dot--on")!;
      return { mg, x: Number(on.getAttribute("cx")), y: Number(on.getAttribute("cy")) };
    });
    for (const { mg, x, y } of [...spots, spots[0]]) {
      fireEvent.pointerDown(s, { clientX: x + 3, clientY: 100 + y, pointerId: 1 });
      fireEvent.pointerUp(s, { pointerId: 1 });
      expect(s).toHaveAttribute("aria-valuetext", says(mg));
    }
  });

  it("keeps the chart for one dose when a shot is missing it, so the dose can be added", () => {
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-11-04", doseMg: 50 },
          { id: "b", date: "2026-11-11" },
        ]}
      />,
    );
    expect(doseSlider()).toBeInTheDocument();
    expect(
      screen.getByText("Tap or drag along the chart to see the dose of a particular shot."),
    ).toBeInTheDocument();
  });

  it("always labels the current dose, even when another sits right next to it", () => {
    // Found in the UI pass: 0 mg took the label and 0.5 mg, the current dose,
    // sat on an unlabelled line beside it and read as zero.
    render(
      <Harness
        shots={[
          { id: "a", date: "2026-11-01", doseMg: 0 },
          { id: "b", date: "2026-11-15", doseMg: 200 },
          { id: "c", date: "2026-12-01", doseMg: 0.5 },
        ]}
      />,
    );
    const labels = [...doseSlider().querySelectorAll(".trends__axis--label")].map(
      (t) => t.textContent,
    );
    expect(labels).toContain("0.5 mg");
    expect(labels).toContain("200 mg");
    expect(labels).not.toContain("0 mg");
  });

  it("lets a missing dose be added from See this shot", () => {
    const onEditShot = vi.fn();
    render(<Harness shots={sited} onEditShot={onEditShot} />);
    fireEvent.keyDown(doseSlider(), { key: "End" });
    fireEvent.keyDown(doseSlider(), { key: "ArrowLeft" });
    fireEvent.keyDown(doseSlider(), { key: "ArrowLeft" });
    const see = seeShot();
    fireEvent.click(see);
    const d = screen.getByRole("dialog", { name: `Shot on ${fmt("2026-11-18")}` });
    fireEvent.click(within(d).getByRole("button", { name: "Add dose" }));
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "r2" }),
      "dose",
      see,
    );
  });

  it("returns focus to the dose chart's See this shot when the sheet closes", async () => {
    render(<Harness shots={sited} />);
    fireEvent.keyDown(doseSlider(), { key: "End" });
    const see = seeShot();
    fireEvent.click(see);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    await expectFocusSettled("after the dose chart's shot sheet closes");
    expect(see).toHaveFocus();
  });

  it("says what the dose chart will draw when no dose was entered", () => {
    render(<Harness shots={[{ id: "a", date: "2026-12-01", injectionSite: "thigh" }]} />);
    expect(
      screen.getByText(
        "A chart of your dose over time appears here once you add the dose when you log a shot.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: /dose/i })).toBeNull();
  });
});

describe("TrendsView — card order", () => {
  it("runs count, timing, sites, then dose", () => {
    const { container } = render(<Harness shots={sited.map((s) => ({ ...s, plannedFor: s.date }))} />);
    const text = container.textContent ?? "";
    const i = (s: string) => text.indexOf(s);
    expect(i("shots logged")).toBeLessThan(i("taken on the planned day"));
    expect(i("taken on the planned day")).toBeLessThan(i("most common in"));
    expect(i("most common in")).toBeLessThan(i("Dose changed"));
  });

  it("states the count as a plain line above the cards, not as a card of its own", () => {
    render(<Harness shots={yearOfShots} />);
    const count = screen.getByText("3 shots logged in the last 6 months.");
    expect(count.closest(".trends__card")).toBeNull();
    expect(count).toHaveClass("trends__count");
  });
});

describe("TrendsView — charts measure their card after appearing late", () => {
  // Found in review: a chart that first rendered its empty line (no wrapper to
  // measure) and then got data kept the 320px fallback forever, because the
  // width hook only looked for its element once, on mount.
  it("sizes the dose and timing charts to the card when data arrives after a range change", () => {
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
    Object.defineProperty(Element.prototype, "clientWidth", {
      configurable: true,
      get() {
        return (this as Element).classList.contains("trends__plot") ? 600 : 0;
      },
    });
    try {
      // Recent shots have no dose and no planned day; an old one has both.
      const shots: ShotEntry[] = [
        { id: "old", date: "2025-12-03", plannedFor: "2025-12-03", doseMg: 50 },
        { id: "old2", date: "2026-01-07", plannedFor: "2026-01-07", doseMg: 50 },
        { id: "new", date: "2026-12-09" },
      ];
      render(<Harness shots={shots} />);
      expect(screen.queryByRole("slider", { name: /dose/i })).toBeNull();
      expect(screen.queryByRole("slider", { name: /timing/i })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "All" }));
      expect(screen.getByRole("slider", { name: /dose/i })).toHaveAttribute("width", "600");
      // The timing slider wraps the dots (and any strips); the SVG is sized.
      expect(
        screen.getByRole("slider", { name: /timing/i }).querySelector("svg"),
      ).toHaveAttribute("width", "600");
    } finally {
      Object.defineProperty(Element.prototype, "clientWidth", desc);
    }
  });
});

describe("marks on the timing chart", () => {
  const iso = (weeksAgo: number) =>
    new Date(Date.UTC(2026, 11, 16) - weeksAgo * 7 * 86_400_000).toISOString().slice(0, 10);
  const log = (weeks: number, felt: (weeksAgo: number) => ShotEntry["offDays"]): ShotEntry[] =>
    Array.from({ length: weeks }, (_, i) => ({
      id: `w${i}`, date: iso(i), plannedFor: iso(i), offDays: felt(i),
    }));
  const marks = () => [...slider().querySelectorAll(".trends__dot")];
  const size = (m: Element) =>
    m.tagName === "rect"
      ? Number(m.getAttribute("width")) * Math.SQRT2
      : 2 * Number(m.getAttribute("r"));

  it("tells the three answers apart by shape, not only by color, and the key matches", () => {
    render(<Harness shots={log(3, (i) => (["none", "right-before", undefined] as const)[i])} />);
    const [unanswered, fine, off] = marks();
    expect(fine.tagName).toBe("circle");
    expect(fine).toHaveAttribute("fill", "var(--chart-fine)");
    expect(off.tagName).toBe("rect");
    expect(off.getAttribute("transform")).toMatch(/^rotate\(45 /);
    expect(off).toHaveAttribute("fill", "var(--felt-off)");
    // A ring: the card shows through the middle.
    expect(unanswered.tagName).toBe("circle");
    expect(unanswered).toHaveAttribute("fill", "var(--bg-card)");
    const rings = slider().querySelectorAll(".trends__ring");
    expect(rings).toHaveLength(1);
    expect(middle(rings[0])).toEqual(middle(unanswered));
    expect(rings[0]).toHaveAttribute("fill", "none");
    expect(rings[0]).toHaveAttribute("stroke", "var(--not-answered)");
    const key = (text: RegExp) =>
      screen.getAllByText(text).map((el) => el.querySelector(".trends__swatch")).find(Boolean)!;
    expect(key(/felt fine/)).toHaveAttribute("class", "trends__swatch");
    expect(key(/felt off/)).toHaveClass("trends__swatch--diamond");
    expect(key(/weren't answered/)).toHaveClass("trends__swatch--ring");
  });

  it("draws plain dots when nobody has answered about mood, since there is no key", () => {
    render(<Harness shots={log(3, () => undefined)} />);
    expect(marks().map((m) => [m.tagName, m.getAttribute("fill")])).toEqual(
      Array(3).fill(["circle", "var(--chart-fine)"]),
    );
  });

  it("keeps two years readable: felt off on top and bigger, and no edge cutting into neighbors", () => {
    render(<Harness shots={log(104, (i) => (i % 5 === 2 ? "right-before" : i % 7 === 3 ? undefined : "none"))} />);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    const all = marks();
    expect(all).toHaveLength(104);
    const off = all.filter((m) => m.tagName === "rect");
    const rest = all.filter((m) => m.tagName !== "rect");
    // SVG paints in document order.
    expect(all.slice(-off.length)).toEqual(off);
    for (const d of rest) expect(d).toHaveAttribute("stroke-width", "0");
    expect(Math.min(...off.map(size))).toBeGreaterThan(2 * Math.max(...rest.map(size)));
  });

  it("rings the picked mark in the text color, whatever its shape", () => {
    render(<Harness shots={log(3, (i) => (["none", "right-before", undefined] as const)[i])} />);
    for (const [key, tag] of [["End", "circle"], ["ArrowLeft", "rect"], ["ArrowLeft", "circle"]]) {
      fireEvent.keyDown(slider(), { key });
      const on = slider().querySelectorAll(".trends__dot--on");
      expect(on).toHaveLength(1);
      expect(on[0].tagName).toBe(tag);
      // The class sets the color, so no color of its own may be in the way.
      expect(marks().at(-1)).toBe(on[0]);
    }
  });
});

describe("several charts in one card, by keyboard", () => {
  const shot = (id: string, date: string, more: Partial<ShotEntry> = {}): ShotEntry => ({
    id, date, plannedFor: date, bleeding: "light", ...more,
  });
  const profile = { ...weekly, bleedingOn: true };
  const bleeding = () => screen.getByRole("slider", { name: /bleeding by shot/i });

  it("starts on the shot already marked, so you can look it up in the next chart", () => {
    render(
      <Harness
        shots={[shot("a", "2026-11-25"), shot("b", "2026-12-02"), shot("c", "2026-12-09"), shot("d", "2026-12-16")]}
        profile={profile}
      />,
    );
    fireEvent.keyDown(slider(), { key: "End" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.keyDown(bleeding(), { key: "ArrowLeft" });
    expect(bleeding()).toHaveAttribute("aria-valuenow", "2");
    fireEvent.keyDown(bleeding(), { key: "ArrowLeft" });
    expect(bleeding()).toHaveAttribute("aria-valuenow", "1");
    // And back up, from the shot marked down there.
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    expect(slider()).toHaveAttribute("aria-valuenow", "1");
    slider().focus();
    fireEvent.keyDown(slider(), { key: "Escape" });
    fireEvent.keyDown(bleeding(), { key: "ArrowLeft" });
    expect(bleeding()).toHaveAttribute("aria-valuenow", "4");
  });
});
