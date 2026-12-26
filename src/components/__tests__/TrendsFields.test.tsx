// Bleeding and cramping in Trends, the mood and energy bar, and the readout
// layout — every decision settled in the "Trends: timing, bleeding, cramping
// and mood" prototype (Alec, 2026-12-18).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { TrendsView } from "../TrendsView";
import type { TrendsRange } from "../../utils/trends";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { formatDateForDisplay } from "../../utils/datetime";

beforeEach(() => localStorage.clear());

const TODAY = "2026-12-17";
const fmt = (d: string) => formatDateForDisplay(d, TODAY);

const rolling: Partial<Profile> = { intervalDays: 7, scheduleMode: "rolling" };
const none: Partial<Profile> = { scheduleMode: "none" };
const both = { bleedingOn: true, crampingOn: true };

// Weekly, with a mix of answers. Dec 3 has a planned date too, so every shot
// but the first is a timing point.
const shots: ShotEntry[] = [
  { id: "s1", date: "2026-11-19", offDays: "none", bleeding: "none", cramping: "none" },
  { id: "s2", date: "2026-11-26", plannedFor: "2026-11-26", offDays: "right-before", bleeding: "light", cramping: "moderate" },
  { id: "s3", date: "2026-12-03", plannedFor: "2026-12-03", offDays: "none", bleeding: "spotting" },
  { id: "s4", date: "2026-12-13", plannedFor: "2026-12-10", bleeding: "heavy", cramping: "severe" },
];

const Harness = ({
  list = shots,
  profile,
}: {
  list?: ShotEntry[];
  profile: Partial<Profile>;
}) => {
  const [range, setRange] = useState<TrendsRange>("all");
  return (
    <TrendsView
      shots={list}
      profile={profile}
      today={TODAY}
      range={range}
      onRangeChange={setRange}
      onEditShot={vi.fn()}
    />
  );
};

/** A copy of a shot with some answers taken away (unanswered, not "none"). */
const without = (s: ShotEntry, ...keys: (keyof ShotEntry)[]): ShotEntry => {
  const copy = { ...s };
  for (const k of keys) delete copy[k];
  return copy;
};

const timing = () => screen.getByRole("slider", { name: /timing/i });
const strip = (root: Element, id: string) =>
  root.querySelector(`[data-strip="${id}"]`);

describe("Trends — bleeding and cramping strips under the timing dots", () => {
  it("leads each strip with a sentence naming the field, inside the timing slider, with its own levels", () => {
    const list = [...shots.slice(0, 3), { ...shots[3], bleeding: "spotting" as const }];
    render(<Harness list={list} profile={{ ...rolling, ...both }} />);
    const s = timing();
    // Timing points s2–s4: bleeding light, spotting, spotting; cramping
    // moderate, unanswered, severe (a tie, so no "mostly").
    for (const [id, sentence, levels] of [
      ["bleeding", "Spotting or menstrual bleeding logged before 3 of 3 shots, mostly spotting.", ["Spotting", "Light", "Heavy"]],
      ["cramping", "Cramping logged before 2 of 2 shots.", ["Mild", "Moderate", "Severe"]],
    ] as const) {
      const g = strip(s, id);
      expect(g, id).not.toBeNull();
      for (const lv of levels) {
        expect(within(g as HTMLElement).getByText(lv)).toBeInTheDocument();
      }
      const p = within(s).getByText(sentence);
      // The sentence sits right above its own strip.
      expect(p.compareDocumentPosition(g as Element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The sentence replaces the old row label, never "You logged".
    expect(within(s).queryByText(/before this shot$/)).toBeNull();
    expect(within(s).queryByText(/You logged/)).toBeNull();
  });

  it("puts month labels under EACH strip, so both read as the same time frame", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    for (const id of ["bleeding", "cramping"]) {
      const g = strip(timing(), id) as HTMLElement;
      // The range runs Nov 26 to today, so December is its one month tick.
      expect(within(g).getByText("Dec")).toBeInTheDocument();
    }
  });

  it("draws a bar only for an answer above None: None and unanswered draw nothing", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    // Timing points are s2, s3, s4. Bleeding: light, spotting, heavy → 3 bars.
    // Cramping: moderate, unanswered, severe → 2 bars.
    expect(strip(timing(), "bleeding")!.querySelectorAll("[data-bar]")).toHaveLength(3);
    expect(strip(timing(), "cramping")!.querySelectorAll("[data-bar]")).toHaveLength(2);
  });

  it("makes a bar's height follow its level", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    const bars = [...strip(timing(), "bleeding")!.querySelectorAll("[data-bar]")];
    expect(bars.map((b) => b.getAttribute("data-level"))).toEqual(["2", "1", "3"]);
  });

  it("leaves out a switched-off field entirely, even though its answers are stored", () => {
    render(<Harness profile={{ ...rolling, crampingOn: true }} />);
    expect(strip(timing(), "bleeding")).toBeNull();
    expect(strip(timing(), "cramping")).not.toBeNull();
    fireEvent.keyDown(timing(), { key: "End" });
    expect(timing().getAttribute("aria-valuetext")).not.toMatch(/bleeding/i);
  });

  it("draws no strip for a field with no answer in view, and hints what to answer", () => {
    const list = shots.map((s) => without(s, "cramping"));
    render(<Harness list={list} profile={{ ...rolling, ...both }} />);
    expect(strip(timing(), "cramping")).toBeNull();
    expect(
      screen.getByText("Answer the pelvic cramping question when you log a shot to see cramping here."),
    ).toBeInTheDocument();
  });

  it("names both fields when neither has an answer yet", () => {
    const list = shots.map((s) => without(s, "cramping", "bleeding"));
    render(<Harness list={list} profile={{ ...rolling, ...both }} />);
    expect(
      screen.getByText(
        "Answer the menstrual bleeding and pelvic cramping questions when you log a shot to see spotting or menstrual bleeding and cramping here.",
      ),
    ).toBeInTheDocument();
  });

  it("draws nothing extra when no field is on", () => {
    render(<Harness profile={rolling} />);
    expect(timing().querySelector("[data-strip]")).toBeNull();
    expect(screen.queryByText(/shows? up here once you answer/)).toBeNull();
  });

  it("marks the picked shot's bars", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    fireEvent.keyDown(timing(), { key: "End" }); // s4
    const on = timing().querySelectorAll('[data-bar][data-selected="true"]');
    expect(on).toHaveLength(2);
  });
});

describe("Trends — the timing card's readout and key", () => {
  it("words an unanswered dot like the other two", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    expect(screen.getByText("Mood and energy weren't answered for this shot")).toBeInTheDocument();
    expect(screen.queryByText("Not answered")).toBeNull();
  });

  it("shows the picked shot in a callout, keeping the headline and key, with the date in bold", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    const headline = screen.getByText("2 of 3 shots were taken on the planned day.");

    fireEvent.keyDown(timing(), { key: "End" }); // s4, Dec 13
    const text = `${fmt("2026-12-13")}: taken 3 days later than planned. Mood and energy weren't answered.`;
    const callout = screen.getByTestId("timing-callout");
    expect(callout).toHaveTextContent(text);
    expect(within(callout).getByText(`${fmt("2026-12-13")}:`).tagName).toBe("STRONG");
    // The strips under the dots draw bleeding and cramping, and SVG bars say
    // nothing to a screen reader, so the slider's spoken value says them too.
    expect(timing()).toHaveAttribute(
      "aria-valuetext",
      `${text} Heavy menstrual bleeding and severe cramping.`,
    );

    // Nothing steps aside: the headline and the key both stay.
    expect(headline).toBeVisible();
    expect(headline.closest("[aria-hidden='true']")).toBeNull();
    expect(screen.getByText("Mood and energy felt fine before this shot")).toBeVisible();
  });

  it("puts See this shot in the callout, above the chart, once a shot is picked", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    expect(screen.queryByRole("button", { name: /See this shot$/ })).toBeNull();
    fireEvent.keyDown(timing(), { key: "End" });
    const see = screen.getByRole("button", { name: /See this shot$/ });
    expect(screen.getByTestId("timing-callout")).toContainElement(see);
    expect(
      timing().compareDocumentPosition(see) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });

  it("scrubs from the bars as well as the dots: one slider covers both", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    const s = timing();
    expect(s).toContainElement(strip(s, "bleeding") as HTMLElement);
    expect(screen.getAllByRole("slider", { name: /timing/i })).toHaveLength(1);
  });
});

describe("Trends — the mood and energy columns", () => {
  const offCard = () =>
    screen.queryByText(/^Mood or energy felt off (most|equally) often/)?.closest("section") ?? null;
  const columns = () =>
    within(offCard() as HTMLElement).getAllByRole("button").filter((b) => b.hasAttribute("data-answer"));
  const bar = (c: HTMLElement) => c.querySelector(".sitebars__bar") as HTMLElement;
  const withMore: ShotEntry[] = [
    ...shots,
    { id: "s5", date: "2026-12-16", plannedFor: "2026-12-17", offDays: "right-before" },
    { id: "s6", date: "2026-12-16", plannedFor: "2026-12-17", offDays: "here-and-there" },
  ];

  it("draws one tappable column per off answer, in the interval's fixed order, like the site chart", () => {
    render(<Harness list={withMore} profile={rolling} />);
    // Five shots answered the question: two right before, one here and there.
    expect(columns().map((c) => c.getAttribute("aria-label"))).toEqual([
      "Right after: no shots",
      "Here and there: 1 of 5 shots",
      "Right before: 2 of 5 shots",
      "Most days: no shots",
    ]);
    const card = offCard() as HTMLElement;
    for (const label of ["Right after", "Here and there", "Right before", "Most days"]) {
      expect(within(card).getByText(label)).toBeInTheDocument();
    }
    // No "Felt fine" column for a rhythm tracker: the timing dots show it.
    expect(within(card).queryByText("Felt fine")).toBeNull();
    // The same scale as the site chart, its ends saying what is counted.
    for (const t of ["All shots", "Half", "No shots"]) expect(within(card).getByText(t)).toBeInTheDocument();
  });

  it("colors the most common answer orange and the rest grey, sized by share of shots", () => {
    render(<Harness list={withMore} profile={rolling} />);
    expect(columns().map((c) => [c.getAttribute("data-answer"), bar(c).getAttribute("data-tone"), bar(c).style.getPropertyValue("--h")])).toEqual([
      ["right-after", "rest", "0%"],
      ["here-and-there", "rest", "20%"],
      ["right-before", "top", "40%"],
      ["most-of-the-time", "rest", "0%"],
    ]);
  });

  it("says what a tapped column counts, its answer capitalized and bold like the other charts", () => {
    render(<Harness list={withMore} profile={rolling} />);
    const card = offCard() as HTMLElement;
    expect(within(card).getByText("Tap a bar to see the number of shots.")).toBeInTheDocument();
    const col = within(card).getByRole("button", { name: "Right before: 2 of 5 shots" });
    fireEvent.click(col);
    expect(col).toHaveAttribute("aria-pressed", "true");
    const callout = within(card).getByTestId("offdays-callout").querySelector(".pin") as HTMLElement;
    expect(callout.textContent).toBe("Right before: 2 of 5 shots.");
    expect(within(callout).getByText("Right before:").tagName).toBe("STRONG");
    // Tapping it again keeps it: only a tap off the chart closes a callout.
    fireEvent.click(col);
    expect(col).toHaveAttribute("aria-pressed", "true");
    // Another column moves the callout to it.
    fireEvent.click(within(card).getByRole("button", { name: "Here and there: 1 of 5 shots" }));
    expect(col).toHaveAttribute("aria-pressed", "false");
    expect(within(card).getByTestId("offdays-callout").querySelector(".pin")!.textContent).toBe(
      "Here and there: 1 of 5 shots.",
    );
  });

  it("hints what to answer under the timing chart when mood was never answered", () => {
    const list = shots.map((s) => without(s, "offDays"));
    render(<Harness list={list} profile={rolling} />);
    expect(
      screen.getByText(
        "Answer “Any days your mood or energy felt off?” when you log a shot to see how your shot timing correlates with your mood and energy.",
      ),
    ).toBeInTheDocument();
  });

  it("drops the mood hint once any shot in view answered it", () => {
    render(<Harness profile={rolling} />);
    expect(screen.queryByText(/to see how your shot timing correlates/)).toBeNull();
  });

  it("is left out for a rhythm tracker when every answer was fine", () => {
    const list = shots.map((s) => ({ ...s, offDays: s.offDays ? ("none" as const) : undefined }));
    render(<Harness list={list} profile={rolling} />);
    expect(screen.queryByText(/most often/)).toBeNull();
    expect(screen.queryByText(/didn't feel off/)).toBeNull();
  });

  it("is left out for a rhythm tracker when nothing was answered", () => {
    const list = shots.map((s) => without(s, "offDays"));
    render(<Harness list={list} profile={rolling} />);
    // No empty mood card: the hint under the timing chart asks instead.
    expect(screen.queryByText(/A chart of when your mood or energy felt off/)).toBeNull();
  });

  it("without a rhythm, shows the same columns as with one: no 'Felt fine', the biggest orange", () => {
    render(<Harness profile={none} />);
    expect(columns().map((c) => [c.getAttribute("aria-label"), bar(c).getAttribute("data-tone")])).toEqual([
      ["Right after: no shots", "rest"],
      ["Here and there: no shots", "rest"],
      ["Right before: 1 of 3 shots", "top"],
      ["Most days: no shots", "rest"],
    ]);
    expect(screen.queryByText("Felt fine")).toBeNull();
  });

  it("without a rhythm, says plainly when every answer was fine, with no columns", () => {
    const list = shots.map((s) => ({ ...s, offDays: "none" as const }));
    render(<Harness list={list} profile={none} />);
    expect(
      screen.getByText("Mood and energy didn't feel off before any shot."),
    ).toBeInTheDocument();
    expect(document.querySelector("[data-answer]")).toBeNull();
  });
});

describe("Trends — bleeding and cramping without a rhythm", () => {
  const card = () => screen.getByRole("slider", { name: /bleeding and cramping/i });

  it("gets its own scrubbable card, led by a sentence per field, each strip labelled", () => {
    render(<Harness profile={{ ...none, ...both }} />);
    const s = card();
    const section = s.closest("section") as HTMLElement;
    // s1–s4: bleeding none, light, spotting, heavy; cramping none, moderate,
    // unanswered, severe.
    expect(section.querySelector(".trends__headline")!.textContent).toBe(
      "Spotting or menstrual bleeding logged before 3 of 4 shots. Cramping logged before 2 of 3 shots.",
    );
    expect(
      within(section).getByText("Tap or drag along the chart to see a particular shot."),
    ).toBeInTheDocument();
    expect(within(strip(s, "bleeding") as HTMLElement).getByText("Spotting or menstrual bleeding")).toBeInTheDocument();
    expect(within(strip(s, "cramping") as HTMLElement).getByText("Cramping")).toBeInTheDocument();
    // Every shot is a column, with no planned date needed: s1–s4, bleeding
    // none/light/spotting/heavy → 3 bars.
    expect(strip(s, "bleeding")!.querySelectorAll("[data-bar]")).toHaveLength(3);
  });

  it("shows the picked shot in a callout above the chart, date in bold, and opens it", () => {
    render(<Harness profile={{ ...none, ...both }} />);
    fireEvent.keyDown(card(), { key: "End" });
    const text = `${fmt("2026-12-13")}: heavy menstrual bleeding and severe cramping.`;
    const callout = screen.getByTestId("fields-callout");
    expect(callout).toHaveTextContent(text);
    expect(within(callout).getByText(`${fmt("2026-12-13")}:`).tagName).toBe("STRONG");
    expect(card()).toHaveAttribute("aria-valuetext", text);
    fireEvent.click(within(callout).getByRole("button", { name: /See this shot$/ }));
    expect(screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-13")}` })).toBeInTheDocument();
  });

  it("sizes its lane for the longest callout, so a wrapped one never lands on the bars", () => {
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest(".pin__measure") && this.classList.contains("pin__box") ? 60 : 0;
      },
    });
    try {
      render(<Harness profile={{ ...none, ...both }} />);
      const lane = screen.getByTestId("fields-callout");
      expect(parseFloat(lane.style.height)).toBeGreaterThanOrEqual(64);
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", desc);
    }
  });

  it("keeps the slider's spoken value to the callout, which already says both", () => {
    render(<Harness profile={{ ...none, ...both }} />);
    fireEvent.keyDown(card(), { key: "End" });
    expect(card()).toHaveAttribute(
      "aria-valuetext",
      `${fmt("2026-12-13")}: heavy menstrual bleeding and severe cramping.`,
    );
  });

  it("is not there when neither field is on", () => {
    render(<Harness profile={none} />);
    expect(screen.queryByRole("slider", { name: /bleeding and cramping/i })).toBeNull();
  });

  it("names the chart and the question when a field is on but never answered", () => {
    const list = shots.map((s) => without(s, "cramping", "bleeding"));
    render(<Harness list={list} profile={{ ...none, crampingOn: true }} />);
    expect(screen.queryByRole("slider", { name: /bleeding and cramping/i })).toBeNull();
    expect(
      screen.getByText(
        "A chart of your cramping before each shot appears here once you answer the pelvic cramping question when you log a shot.",
      ),
    ).toBeInTheDocument();
  });

  it("names both fields in the empty chart when neither was answered", () => {
    const list = shots.map((s) => without(s, "cramping", "bleeding"));
    render(<Harness list={list} profile={{ ...none, ...both }} />);
    expect(
      screen.getByText(
        "A chart of your spotting or menstrual bleeding and cramping before each shot appears here once you answer the menstrual bleeding and pelvic cramping questions when you log a shot.",
      ),
    ).toBeInTheDocument();
  });
});

describe("Trends — every readout leads with its date in bold", () => {
  it("bolds the date on the dose chart's readout", () => {
    const list: ShotEntry[] = [
      { id: "d1", date: "2026-11-25", doseMg: 50 },
      { id: "d2", date: "2026-12-02", doseMg: 60 },
    ];
    render(<Harness list={list} profile={none} />);
    const dose = screen.getByRole("slider", { name: /dose/i });
    fireEvent.keyDown(dose, { key: "End" });
    // In the live callout: the lane's hidden measuring copies say it too.
    const lane = screen.getByTestId("dose-callout");
    expect(within(lane).getByText(`${fmt("2026-12-02")}:`).tagName).toBe("STRONG");
  });
});

describe("Trends — strips edge cases", () => {
  it("draws thin square bars when two years of weekly shots crowd a phone", () => {
    const many: ShotEntry[] = Array.from({ length: 104 }, (_, i) => {
      const d = new Date(Date.UTC(2024, 11, 18 + i * 7)).toISOString().slice(0, 10);
      return { id: `w${i}`, date: d, plannedFor: d, bleeding: "heavy" };
    });
    render(<Harness list={many} profile={{ ...rolling, bleedingOn: true }} />);
    const bars = strip(timing(), "bleeding")!.querySelectorAll("[data-bar]");
    expect(bars).toHaveLength(104);
    expect([...bars].every((b) => b.tagName === "rect")).toBe(true);
    // Thin, but filling most of each column so the pattern still reads.
    const x = [...bars].map((b) => Number(b.getAttribute("x")));
    const spacing = (x[x.length - 1] - x[0]) / (x.length - 1);
    expect(Number(bars[0].getAttribute("width"))).toBeGreaterThanOrEqual(spacing * 0.69);
  });

  it("rounds the top of a bar when there is room", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    const bars = strip(timing(), "bleeding")!.querySelectorAll("[data-bar]");
    expect([...bars].every((b) => b.tagName === "path")).toBe(true);
  });
});
