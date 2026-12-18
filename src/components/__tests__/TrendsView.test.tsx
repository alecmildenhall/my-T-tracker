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

describe("TrendsView — empty and short histories", () => {
  it("says the first shot will show up, with no range buttons, when nothing is logged", () => {
    render(<Harness shots={[]} />);
    expect(
      screen.getByText("No shots logged yet. Your first one shows up here."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: /time range/i }),
    ).not.toBeInTheDocument();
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
      expect(screen.queryByText(/Shows up from|fills in/)).toBeNull();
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
        "Shows up from your second shot, once there is one to count from.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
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
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "When your mood or energy felt off, it was most often in the days right before a shot.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("2 of 3 shots answered.")).toBeInTheDocument();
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
    expect(screen.getByText("Not answered")).toBeInTheDocument();
    // Timing replaces the separate off-days chart rather than sitting beside it.
    expect(
      screen.queryByText(/it was most often/),
    ).not.toBeInTheDocument();
  });

  it("leaves the key out when no shot in view has the mood question answered", () => {
    render(
      <Harness
        shots={[{ id: "x", date: "2026-12-09", plannedFor: "2026-12-09" }]}
      />,
    );
    expect(screen.queryByText("Not answered")).not.toBeInTheDocument();
  });

  it("keeps the axis readable when one shot was far from its planned day", () => {
    // Found in the browser pass: one shot 20 days out drew 41 gridlines and
    // stacked every label on the planned-day line. (Each label is two tspans,
    // so textContent runs the lines together.)
    const { container } = render(
      <Harness
        shots={[
          ...yearOfShots,
          { id: "far", date: "2026-11-20", plannedFor: "2026-10-31" },
        ]}
      />,
    );
    const labels = [...container.querySelectorAll(".trends__axis--label")].map(
      (t) => t.textContent,
    );
    expect(labels).toEqual(["Plannedday", "10 dayslater", "10 daysearlier"]);
    expect(container.querySelectorAll(".trends__grid").length).toBeLessThanOrEqual(5);
  });

  it("is a slider a keyboard can scrub, starting from the newest shot", () => {
    render(<Harness shots={yearOfShots} />);
    const s = slider();
    expect(s).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    // Nothing selected yet, so the first move lands on the newest shot.
    expect(s).toHaveAttribute("aria-valuenow", "3");
    expect(
      screen.getByText(`${fmt("2026-12-09")}: taken on the planned day.`, {
        exact: false,
      }),
    ).toBeInTheDocument();
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s).toHaveAttribute("aria-valuenow", "2");
    expect(s.getAttribute("aria-valuetext")).toMatch(
      /taken 2 days later than planned, and your mood or energy felt off in the days right before it/,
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
