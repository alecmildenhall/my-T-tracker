import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { useState } from "react";
import { TrendsView, type ShotField } from "../TrendsView";
import type { TrendsRange } from "../../utils/trends";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { formatDateForDisplay } from "../../utils/datetime";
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
/** A readout whose date is bold is split across elements; match its span's
 *  whole text. */
const readoutSpan = (text: string) =>
  screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === text);

describe("TrendsView — empty and short histories", () => {
  it("names the charts that appear, with no range buttons, when nothing is logged", () => {
    render(<Harness shots={[]} />);
    expect(
      screen.getByText(
        "Charts showing how your shot timing correlates with your mood and energy, which shot sites have the most pain and soreness, and how your dose changes over time appear here once you log your first shot.",
      ),
    ).toBeInTheDocument();
    // One card for the whole page, not one empty card per chart.
    expect(document.querySelectorAll(".trends__card")).toHaveLength(1);
    expect(
      screen.queryByRole("group", { name: /time range/i }),
    ).not.toBeInTheDocument();
  });

  it("leaves shot timing out of the no-shots card when no rhythm is tracked", () => {
    render(<Harness shots={[]} profile={notTracking} />);
    expect(
      screen.getByText(
        "Charts showing when your mood or energy feels off between shots, which shot sites have the most pain and soreness, and how your dose changes over time appear here once you log your first shot.",
      ),
    ).toBeInTheDocument();
  });

  it("names bleeding and cramping in the no-shots card only while they are on", () => {
    render(
      <Harness shots={[]} profile={{ ...weekly, bleedingOn: true, crampingOn: true }} />,
    );
    expect(
      screen.getByText(
        "Charts showing how your shot timing correlates with your mood, energy, bleeding and cramping, which shot sites have the most pain and soreness, and how your dose changes over time appear here once you log your first shot.",
      ),
    ).toBeInTheDocument();
  });

  it("says bleeding and cramping change from shot to shot when no rhythm is tracked", () => {
    render(
      <Harness shots={[]} profile={{ ...notTracking, bleedingOn: true, crampingOn: true }} />,
    );
    expect(
      screen.getByText(
        "Charts showing when your mood or energy feels off between shots, how your bleeding and cramping change from shot to shot, which shot sites have the most pain and soreness, and how your dose changes over time appear here once you log your first shot.",
      ),
    ).toBeInTheDocument();
  });

  it("names only the optional field that is on in the no-shots card", () => {
    render(<Harness shots={[]} profile={{ ...notTracking, crampingOn: true }} />);
    expect(
      screen.getByText(
        "Charts showing when your mood or energy feels off between shots, how your cramping changes from shot to shot, which shot sites have the most pain and soreness, and how your dose changes over time appear here once you log your first shot.",
      ),
    ).toBeInTheDocument();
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
      expect(screen.getByText("0 shots logged in the last 6 months.")).toBeInTheDocument();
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
    expect(screen.getByText("1 shot logged.")).toBeInTheDocument();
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
    expect(screen.getByText("4 shots logged.")).toBeInTheDocument();
  });
});

describe("TrendsView — timing", () => {
  it("is hidden entirely when no rhythm is tracked, and the off-days chart takes its place", () => {
    render(<Harness shots={yearOfShots} profile={notTracking} />);
    // Scoped to timing: the dose chart below is a slider too.
    expect(screen.queryByRole("slider", { name: /timing/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "When your mood or energy felt off, it was most often in the days right before a shot.",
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
      screen.getByText("Shot logged without mood or energy"),
    ).toBeInTheDocument();
    // The off-days bar now sits under the timing chart for a rhythm tracker
    // too, since the dots can't say WHEN the off days fell (Alec, 2026-12-18).
    expect(
      screen.getByText(
        "When your mood or energy felt off, it was most often in the days right before a shot.",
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
      screen.queryByText("Shot logged without mood or energy"),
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
    expect(screen.getByTestId("timing-readout").textContent).toMatch(
      new RegExp(`^${fmt("2026-12-09")}: taken on the planned day\\.`),
    );
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s).toHaveAttribute("aria-valuenow", "2");
    expect(s.getAttribute("aria-valuetext")).toMatch(
      /taken 2 days later than planned\. In the 9 days since your previous shot, mood or energy felt off in the last few days\./,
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

describe("TrendsView — see this shot", () => {
  const pick = () => {
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" }); // shot b
    fireEvent.click(screen.getByRole("button", { name: "See this shot" }));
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
      within(d).getByRole("button", { name: "Add injection pain" }),
    ).toBeInTheDocument();
  });

  it("opens the full editor on the tapped field, or at the top for Edit", () => {
    const onEditShot = vi.fn();
    render(<Harness shots={yearOfShots} onEditShot={onEditShot} />);
    let d = pick();
    fireEvent.click(within(d).getByRole("button", { name: "Add injection pain" }));
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "b" }),
      "pain",
      // Named, so the editor can hand focus back here: in a browser the
      // editor mounts while #root is inert, and "whatever had focus" is <body>.
      screen.getByRole("button", { name: "See this shot" }),
    );
    // The details sheet steps aside for the editor rather than stacking under it.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // The selection survives the trip, so the same shot is one tap away.
    fireEvent.click(screen.getByRole("button", { name: "See this shot" }));
    d = screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-04")}` });
    fireEvent.click(within(d).getByRole("button", { name: "Edit this shot" }));
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "b" }),
      undefined,
      screen.getByRole("button", { name: "See this shot" }),
    );
  });

  it("offers to add soreness only once the shot is old enough to say", () => {
    const withYoung = [
      ...yearOfShots,
      { id: "d", date: "2026-12-16", plannedFor: "2026-12-16" },
    ];
    render(<Harness shots={withYoung} />);
    fireEvent.keyDown(slider(), { key: "End" }); // Dec 16, one day old
    fireEvent.click(screen.getByRole("button", { name: "See this shot" }));
    let d = screen.getByRole("dialog");
    expect(
      within(d).queryByRole("button", { name: /Add how long was it sore/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(d).getByRole("button", { name: "Close" }));

    fireEvent.keyDown(slider(), { key: "ArrowLeft" }); // Dec 9, eight days old
    fireEvent.click(screen.getByRole("button", { name: "See this shot" }));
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
    fireEvent.click(screen.getByRole("button", { name: "See this shot" }));
    const d = screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-04")}` });
    fireEvent.click(
      within(d).getByRole("button", { name: /Add how long was it sore/i }),
    );
    expect(onEditShot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "c" }),
      "soreness",
      screen.getByRole("button", { name: "See this shot" }),
    );
  });

  it("offers no soreness Add on the latest shot: it is asked when you log the next", () => {
    render(<Harness shots={yearOfShots} />);
    fireEvent.keyDown(slider(), { key: "End" }); // Dec 9, the latest, 8 days old
    fireEvent.click(screen.getByRole("button", { name: "See this shot" }));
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
    expect(screen.getByRole("button", { name: "See this shot" })).toHaveFocus();
  });
});

/* ------------------------------------------------------- PR 2: sites, dose */

const sited: ShotEntry[] = [
  { id: "r1", date: "2026-11-04", injectionSitePosition: "right", injectionSite: "glute", pain: "severe", afterSoreness: "week-plus", afterLump: false, doseMg: 50 },
  { id: "l1", date: "2026-11-11", injectionSitePosition: "left", injectionSite: "glute", pain: "mild", afterSoreness: "none", afterLump: true, doseMg: 50 },
  { id: "r2", date: "2026-11-18", injectionSitePosition: "right", injectionSite: "glute", pain: "moderate", afterSoreness: "several-days", afterLump: false },
  { id: "l2", date: "2026-11-25", injectionSitePosition: "left", injectionSite: "glute", pain: "none", afterSoreness: "day-or-two", afterLump: true, doseMg: 60 },
  { id: "r3", date: "2026-12-02", injectionSitePosition: "right", injectionSite: "glute", pain: "none", doseMg: 60 },
];

const doseSlider = () => screen.getByRole("slider", { name: /dose/i });

describe("TrendsView — shot sites", () => {
  it("has no rotation grid: the last shot site lives on Home instead", () => {
    render(<Harness shots={sited} />);
    expect(screen.queryByRole("slider", { name: /shot sites/i })).toBeNull();
    expect(screen.queryByText(/newest on the right/)).toBeNull();
    expect(screen.queryByText(/last shot/i)).toBeNull();
  });

  it("compares pain, lumps and soreness by site, led by a sentence", () => {
    render(<Harness shots={sited} />);
    expect(
      screen.getByText(
        "Your right glute had the most pain and soreness. Your left glute had the most lumps.",
      ),
    ).toBeInTheDocument();
    for (const k of ["Moderate/severe pain", "Lump", "Sore for days"]) {
      expect(screen.getAllByText(k).length).toBeGreaterThan(0);
    }
    // The scale's ends say what is counted, not a bare "All" and "None".
    const card = screen.getByText(/had the most pain/).closest("section") as HTMLElement;
    for (const t of ["All shots", "Half", "No shots"]) expect(within(card).getByText(t)).toBeInTheDocument();
    const bar = screen.getByRole("button", {
      name: "right glute, Moderate/severe pain: 2 of 3 shots",
    });
    fireEvent.click(bar);
    expect(bar).toHaveAttribute("aria-pressed", "true");
    const readout = bar.closest("section")!.querySelector(".trends__readout") as HTMLElement;
    expect(readout.textContent).toBe("Right glute: 2 of 3 shots had moderate or severe pain.");
    // Led like every other chart's readout: capitalized, and bold.
    expect(within(readout).getByText("Right glute:").tagName).toBe("STRONG");
  });

  it("draws no bar for a measure a site never answered", () => {
    const partial: ShotEntry[] = [
      { id: "a", date: "2026-11-04", injectionSite: "thigh", afterLump: true },
      { id: "b", date: "2026-11-11", injectionSite: "glute", pain: "severe" },
    ];
    render(<Harness shots={partial} />);
    expect(screen.queryByRole("button", { name: /^glute, Lump/ })).toBeNull();
    expect(screen.getByRole("button", { name: "thigh, Lump: 1 of 1 shot" })).toBeInTheDocument();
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
        "Add the shot site and answer the soreness question when you log a shot to see a chart comparing pain, lumps and soreness at each shot site.",
      ),
    ).toBeInTheDocument();
  });

  it("asks only for the site when every site question has an answer", () => {
    const noSite: ShotEntry[] = [
      { id: "a", date: "2026-11-04", pain: "severe", afterLump: false, afterSoreness: "none" },
    ];
    render(<Harness shots={noSite} />);
    expect(
      screen.getByText(
        "Add the shot site when you log a shot to see a chart comparing pain, lumps and soreness at each shot site.",
      ),
    ).toBeInTheDocument();
  });

  it("hints at a site question nobody answered, under the site chart", () => {
    render(<Harness shots={sited.map((s) => ({ ...s, pain: undefined }))} />);
    expect(
      screen.getByText(
        "Answer the injection pain question when you log a shot to see pain at each shot site too.",
      ),
    ).toBeInTheDocument();
  });

  it("names every missing site question in one hint", () => {
    render(<Harness shots={sited.map((s) => ({ ...s, afterLump: undefined, afterSoreness: undefined }))} />);
    expect(
      screen.getByText(
        "Answer the lump and soreness questions when you log a shot to see lumps and soreness at each shot site too.",
      ),
    ).toBeInTheDocument();
  });

  it("has no site hint when every site question has an answer", () => {
    render(<Harness shots={sited} />);
    expect(screen.queryByText(/at each shot site too/)).toBeNull();
  });

  it("names the questions to answer when shots have a site but none of them were answered", () => {
    render(<Harness shots={[{ id: "a", date: "2026-12-01", injectionSite: "thigh" }]} profile={notTracking} />);
    expect(
      screen.getByText(
        "A chart comparing pain, lumps and soreness at each shot site appears here once you answer the injection pain, soreness or lump questions when you log a shot.",
      ),
    ).toBeInTheDocument();
  });

  it("says what the site chart will draw when nothing it uses has been answered", () => {
    render(<Harness shots={[{ id: "a", date: "2026-12-01" }]} profile={notTracking} />);
    expect(
      screen.getByText(
        "A chart comparing pain, lumps and soreness at each shot site appears here once you add the shot site and answer those questions when you log a shot.",
      ),
    ).toBeInTheDocument();
  });
});

describe("TrendsView — dose", () => {
  it("leads with the current dose and the latest change", () => {
    render(<Harness shots={sited} />);
    expect(
      screen.getByText(`Your current dose is 60 mg, changed from 50 mg on ${fmt("2026-11-25")}.`),
    ).toBeInTheDocument();
  });

  it("is a slider that scrubs every shot, including one with no dose", () => {
    render(<Harness shots={sited} />);
    const s = doseSlider();
    fireEvent.keyDown(s, { key: "End" });
    expect(s).toHaveAttribute("aria-valuetext", `${fmt("2026-12-02")}: 60 mg.`);
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s).toHaveAttribute("aria-valuetext", `${fmt("2026-11-18")}: no dose entered.`);
    expect(readoutSpan(`${fmt("2026-11-18")}: no dose entered.`)).toBeInTheDocument();
  });

  it("breaks the line at a shot with no dose rather than bridging it", () => {
    render(<Harness shots={sited} />);
    const line = doseSlider().querySelector(".dose__line")!;
    // r1-l1, then a break for r2, then l2-r3: two separate runs.
    expect(line.getAttribute("d")!.match(/M/g)).toHaveLength(2);
    expect(doseSlider().querySelectorAll(".dose__gap")).toHaveLength(1);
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
    const see = screen.getByRole("button", { name: "See this shot" });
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
    const see = screen.getByRole("button", { name: "See this shot" });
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
    expect(i("taken on the planned day")).toBeLessThan(i("had the most"));
    expect(i("had the most")).toBeLessThan(i("Your current dose"));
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
