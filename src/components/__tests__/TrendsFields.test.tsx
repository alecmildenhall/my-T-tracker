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
const strip = (id: string) => document.querySelector(`[data-strip="${id}"]`);
/** Bleeding and cramping are charts of their own, each a slider. */
const fieldChart = (name: "bleeding" | "cramping") =>
  screen.getByRole("slider", { name: new RegExp(`${name} by shot`, "i") });
const callouts = () => [...document.querySelectorAll(".pin")].map((p) => p.closest("[data-testid]")!.getAttribute("data-testid"));
const cursors = (root: Element | null) =>
  [...(root?.querySelectorAll(".trends__cursor") ?? [])].map((l) => Number(l.getAttribute("x1")));

describe("Trends — bleeding and cramping strips under the timing dots", () => {
  it("leads each strip with a sentence naming the field, on a slider of its own, with its own levels", () => {
    const list = [...shots.slice(0, 3), { ...shots[3], bleeding: "spotting" as const }];
    render(<Harness list={list} profile={{ ...rolling, ...both }} />);
    const card = timing().closest("section") as HTMLElement;
    // Timing points s2–s4: bleeding light, spotting, spotting; cramping
    // moderate, unanswered, severe (a tie, so no "mostly").
    for (const [id, sentence, levels] of [
      ["bleeding", "Spotting or menstrual bleeding logged before 3 of 3 shots, mostly spotting.", ["Spotting", "Light", "Heavy"]],
      ["cramping", "Cramping logged before 2 of 2 shots.", ["Mild", "Moderate", "Severe"]],
    ] as const) {
      const g = strip(id);
      expect(fieldChart(id)).toContainElement(g as HTMLElement);
      expect(timing()).not.toContainElement(g as HTMLElement);
      expect(g, id).not.toBeNull();
      for (const lv of levels) {
        expect(within(g as HTMLElement).getByText(lv)).toBeInTheDocument();
      }
      const p = within(card).getByText(sentence);
      // The sentence sits right above its own strip.
      expect(p.compareDocumentPosition(g as Element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The sentence replaces the old row label, never "You logged".
    expect(within(card).queryByText(/logged before this shot$/)).toBeNull();
    expect(within(card).queryByText(/You logged/)).toBeNull();
  });

  it("puts month labels under EACH strip, so both read as the same time frame", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    for (const id of ["bleeding", "cramping"]) {
      const g = strip(id) as HTMLElement;
      // The range runs Nov 26 to today, so December is its one month tick.
      expect(within(g).getByText("Dec")).toBeInTheDocument();
    }
  });

  it("draws a bar only for an answer above None: None and unanswered draw nothing", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    // Timing points are s2, s3, s4. Bleeding: light, spotting, heavy → 3 bars.
    // Cramping: moderate, unanswered, severe → 2 bars.
    expect(strip("bleeding")!.querySelectorAll("[data-bar]")).toHaveLength(3);
    expect(strip("cramping")!.querySelectorAll("[data-bar]")).toHaveLength(2);
  });

  it("makes a bar's height follow its level", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    const bars = [...strip("bleeding")!.querySelectorAll("[data-bar]")];
    expect(bars.map((b) => b.getAttribute("data-level"))).toEqual(["2", "1", "3"]);
  });

  it("leaves out a switched-off field entirely, even though its answers are stored", () => {
    render(<Harness profile={{ ...rolling, crampingOn: true }} />);
    expect(strip("bleeding")).toBeNull();
    expect(strip("cramping")).not.toBeNull();
    fireEvent.keyDown(timing(), { key: "End" });
    expect(timing().getAttribute("aria-valuetext")).not.toMatch(/bleeding/i);
  });

  it("draws no strip for a field with no answer in view, and hints what to answer", () => {
    const list = shots.map((s) => without(s, "cramping"));
    render(<Harness list={list} profile={{ ...rolling, ...both }} />);
    expect(strip("cramping")).toBeNull();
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
    expect(document.querySelector("[data-strip]")).toBeNull();
    expect(screen.queryByRole("slider", { name: /by shot/ })).toBeNull();
    expect(screen.queryByText(/shows? up here once you answer/)).toBeNull();
  });

  it("marks the picked shot's bar, only in the chart that was tapped", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    fireEvent.keyDown(fieldChart("bleeding"), { key: "End" }); // s4
    expect(strip("bleeding")!.querySelectorAll('[data-bar][data-selected="true"]')).toHaveLength(1);
    expect(strip("cramping")!.querySelectorAll('[data-bar][data-selected="true"]')).toHaveLength(0);
  });
});

// Alec, 2026-12-25: bleeding and cramping couldn't be picked on their own, and
// a tap on them answered with the shot's timing, at the top of the card.
describe.each([
  ["with a rhythm", rolling, true],
  ["without a rhythm", none, false],
] as const)("Trends — each chart answers its own taps, %s", (_, rhythm, dots) => {
  const show = () => render(<Harness profile={{ ...rhythm, ...both }} />);
  const pin = () => document.querySelector(".pin");

  it("says only what the tapped chart shows, right above it", () => {
    show();
    for (const [name, says] of [
      ["bleeding", "heavy menstrual bleeding."],
      ["cramping", "severe cramping."],
    ] as const) {
      fireEvent.keyDown(fieldChart(name), { key: "End" });
      const text = `${fmt("2026-12-13")}: ${says}`;
      expect(callouts()).toEqual([`${name}-callout`]);
      expect(pin()).toHaveAccessibleName(`${text} See this shot`);
      expect(within(pin() as HTMLElement).getByText(`${fmt("2026-12-13")}:`).tagName).toBe("STRONG");
      expect(fieldChart(name)).toHaveAttribute("aria-valuetext", text);
      // Between that chart's own sentence and its bars.
      const summary = screen.getByText(name === "bleeding" ? /bleeding logged before/ : /^Cramping logged before/);
      expect(summary.compareDocumentPosition(pin()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(pin()!.compareDocumentPosition(fieldChart(name)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("marks the same shot in the other charts with a line, and nothing more", () => {
    show();
    fireEvent.keyDown(fieldChart("cramping"), { key: "End" });
    const [x] = cursors(strip("cramping"));
    expect(cursors(strip("bleeding"))).toEqual([x]);
    expect(fieldChart("bleeding")).toHaveAttribute("aria-valuetext", "No shot selected");
    if (!dots) return;
    expect(cursors(timing())).toEqual([x]);
    expect(timing().querySelector(".trends__dot--on")).toBeNull();
    expect(timing()).toHaveAttribute("aria-valuetext", "No shot selected");
    // And the other way round.
    fireEvent.keyDown(timing(), { key: "Home" });
    expect(callouts()).toEqual(["timing-callout"]);
    const [first] = cursors(timing());
    expect(first).toBeLessThan(x);
    expect(cursors(strip("bleeding"))).toEqual([first]);
    expect(cursors(strip("cramping"))).toEqual([first]);
    expect(document.querySelector('[data-bar][data-selected="true"]')).toBeNull();
  });

  it("clears every mark on a tap off the charts", () => {
    show();
    fireEvent.keyDown(fieldChart("cramping"), { key: "End" });
    fireEvent.pointerDown(screen.getByText(/^Cramping logged before/));
    expect(callouts()).toEqual([]);
    expect(cursors(document.body)).toEqual([]);
  });

  it("opens the shot from either callout", () => {
    show();
    fireEvent.keyDown(fieldChart("bleeding"), { key: "End" });
    fireEvent.click(pin()!);
    expect(screen.getByRole("dialog", { name: `Shot on ${fmt("2026-12-13")}` })).toBeInTheDocument();
  });

  it("hands focus to the chart whose callout Escape closed, not the card's first", () => {
    show();
    fireEvent.keyDown(fieldChart("cramping"), { key: "End" });
    (pin() as HTMLElement).focus();
    fireEvent.keyDown(pin()!, { key: "Escape" });
    expect(pin()).toBeNull();
    expect(fieldChart("cramping")).toHaveFocus();
  });

  it("picks from a press on the bars, by x", () => {
    show();
    const s = fieldChart("bleeding");
    const width = Number(s.getAttribute("width"));
    vi.spyOn(s, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: width, bottom: 68, width, height: 68, x: 0, y: 0, toJSON: () => ({}),
    });
    fireEvent.pointerDown(s, { clientX: width, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(s, { pointerId: 1 });
    expect(pin()).toHaveTextContent(`${fmt("2026-12-13")}: heavy menstrual bleeding.`);
    fireEvent.pointerDown(s, { clientX: 0, clientY: 5, pointerId: 1 });
    expect(pin()).not.toHaveTextContent(fmt("2026-12-13"));
  });

  it("sizes each lane for its longest callout, so a wrapped one never lands on the bars", () => {
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.closest(".pin__measure") && this.classList.contains("pin__box") ? 60 : 0;
      },
    });
    try {
      show();
      for (const name of ["bleeding", "cramping"]) {
        expect(parseFloat(screen.getByTestId(`${name}-callout`).style.height)).toBeGreaterThanOrEqual(64);
      }
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", desc);
    }
  });
});

describe("Trends — a new range that takes the tapped chart away", () => {
  it("takes its callout and the other charts' lines with it", () => {
    const list: ShotEntry[] = [
      { id: "o", date: "2026-02-05", plannedFor: "2026-02-05", bleeding: "light", cramping: "mild" },
      ...shots.map((s) => without(s, "cramping")),
    ];
    render(<Harness list={list} profile={{ ...rolling, ...both }} />);
    // A shot in both ranges, picked in the chart only one of them has.
    fireEvent.keyDown(fieldChart("cramping"), { key: "End" });
    expect(cursors(document.body)).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "6 months" }));
    expect(strip("cramping")).toBeNull();
    expect(callouts()).toEqual([]);
    expect(cursors(document.body)).toEqual([]);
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
    // Bleeding and cramping say their own, on their own sliders.
    expect(timing()).toHaveAttribute("aria-valuetext", text);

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
  it("gets a card of its own, each chart led by its sentence and a hint", () => {
    render(<Harness profile={{ ...none, ...both }} />);
    const section = fieldChart("bleeding").closest("section") as HTMLElement;
    expect(section).toContainElement(fieldChart("cramping"));
    // s1–s4: bleeding none, light, spotting, heavy; cramping none, moderate,
    // unanswered, severe.
    expect([...section.querySelectorAll(".trends__headline")].map((h) => h.textContent)).toEqual([
      "Spotting or menstrual bleeding logged before 3 of 4 shots.",
      "Cramping logged before 2 of 3 shots.",
    ]);
    expect(within(section).getAllByText("Tap or drag to see a particular shot.")).toHaveLength(2);
    // Every shot is a column, with no planned date needed: s1–s4, bleeding
    // none/light/spotting/heavy → 3 bars.
    expect(strip("bleeding")!.querySelectorAll("[data-bar]")).toHaveLength(3);
  });

  it("says a question wasn't answered rather than leaving a blank", () => {
    render(<Harness profile={{ ...none, ...both }} />);
    fireEvent.keyDown(fieldChart("cramping"), { key: "End" });
    fireEvent.keyDown(fieldChart("cramping"), { key: "ArrowLeft" }); // s3
    expect(screen.getByTestId("cramping-callout")).toHaveTextContent(
      `${fmt("2026-12-03")}: cramping wasn't answered.`,
    );
  });

  it("is not there when neither field is on", () => {
    render(<Harness profile={none} />);
    expect(screen.queryByRole("slider", { name: /by shot/i })).toBeNull();
  });

  it("names the chart and the question when a field is on but never answered", () => {
    const list = shots.map((s) => without(s, "cramping", "bleeding"));
    render(<Harness list={list} profile={{ ...none, crampingOn: true }} />);
    expect(screen.queryByRole("slider", { name: /by shot/i })).toBeNull();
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
    const bars = strip("bleeding")!.querySelectorAll("[data-bar]");
    expect(bars).toHaveLength(104);
    expect([...bars].every((b) => b.tagName === "rect")).toBe(true);
    // Thin, but filling most of each column so the pattern still reads.
    const x = [...bars].map((b) => Number(b.getAttribute("x")));
    const spacing = (x[x.length - 1] - x[0]) / (x.length - 1);
    expect(Number(bars[0].getAttribute("width"))).toBeGreaterThanOrEqual(spacing * 0.69);
  });

  it("rounds the top of a bar when there is room", () => {
    render(<Harness profile={{ ...rolling, ...both }} />);
    const bars = strip("bleeding")!.querySelectorAll("[data-bar]");
    expect([...bars].every((b) => b.tagName === "path")).toBe(true);
  });
});
