// "Since your previous shot": one section on the log sheet for every question
// about the days between the previous shot and this one (layout A, picked by
// Alec 2026-12-18). Mood or energy, Bleeding, Cramping, how the previous shot
// was sore and any lump from it, under one heading with the dates said once.
// Editing a shot asks the same thing as logging it: always about the shot
// BEFORE, and the answers are stored on that shot.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ShotForm, type SaveOutcome, type ShotDraft } from "../ShotForm";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { formatDateForDisplay, todayLocalISO } from "../../utils/datetime";
import { addDaysCivil } from "../../utils/schedule";

beforeEach(() => localStorage.clear());

// A typed stand-in for App's handler, so the calls can be read back with their
// second argument.
const updated = () =>
  vi.fn<(shot: ShotEntry, previous?: unknown) => SaveOutcome>(() => "saved");
const daysAgo = (n: number) => addDaysCivil(todayLocalISO(), -n);
const BOTH: Partial<Profile> = { bleedingOn: true, crampingOn: true };
const section = () =>
  screen.getByRole("region", { name: "Since your previous shot" });
const save = () =>
  fireEvent.click(
    screen.getByRole("button", { name: /^(Save shot|Update shot)$/ }),
  );
// The dates as SHOWN: each legend also carries them, visually hidden, for
// screen readers, and those copies are not what a sighted reader sees.
const shown = { ignore: ".visually-hidden, script, style" };
const line = (prev: string, self: string) =>
  `From your previous shot, on ${formatDateForDisplay(prev)}, until this one, on ${formatDateForDisplay(self)}`;

describe("logging a shot", () => {
  const prev: ShotEntry = {
    id: "prev",
    date: daysAgo(9),
    injectionSitePosition: "right",
    injectionSite: "glute",
  };

  it("puts every since-previous question in one section, dates said once", () => {
    render(<ShotForm onAddShot={vi.fn()} shots={[prev]} profile={BOTH} />);
    const s = section();
    expect(
      within(s).getAllByRole("heading", { name: "Since your previous shot" }),
    ).toHaveLength(1);
    // Said once, visibly.
    expect(within(s).getAllByText(line(daysAgo(9), todayLocalISO()), shown)).toHaveLength(1);
    for (const name of [
      /^Any days your mood or energy felt off\?/,
      /^Any menstrual bleeding/,
      /^Any pelvic cramping/,
      /^How long was your previous shot sore\?/,
      /^Any lump from it that hasn’t absorbed\?$/,
    ]) {
      expect(within(s).getByRole("group", { name })).toBeInTheDocument();
    }
    // Only one "Since your previous shot" heading on the whole sheet.
    expect(
      screen.getAllByRole("heading", { name: "Since your previous shot" }),
    ).toHaveLength(1);
    expect(screen.queryByText(/Your previous shot, in your/)).toBeNull();
  });

  it("keeps the dates in each question's name for screen readers", () => {
    render(<ShotForm onAddShot={vi.fn()} shots={[prev]} profile={BOTH} />);
    const dates = line(daysAgo(9), todayLocalISO());
    for (const q of ["Any days your mood or energy felt off?", "Any menstrual bleeding since your previous shot?", "Any pelvic cramping since your previous shot?"]) {
      expect(
        screen.getByRole("group", { name: `${q} ${dates}` }),
      ).toBeInTheDocument();
    }
  });

  it("names the previous shot's site under the soreness question", () => {
    render(<ShotForm onAddShot={vi.fn()} shots={[prev]} />);
    expect(
      screen.getByRole("group", {
        name: "How long was your previous shot sore? Previous shot was in your right glute.",
      }),
    ).toBeInTheDocument();
  });

  it("says nothing about the site when the previous shot has none", () => {
    render(
      <ShotForm onAddShot={vi.fn()} shots={[{ id: "p", date: daysAgo(9) }]} />,
    );
    expect(
      screen.getByRole("group", { name: "How long was your previous shot sore?" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Previous shot was in/)).toBeNull();
  });

  it("comes after the questions about this shot, and before Notes", () => {
    render(<ShotForm onAddShot={vi.fn()} shots={[prev]} />);
    const s = section();
    const pain = screen.getByRole("group", { name: /^Injection pain/ });
    const notes = screen.getByLabelText("Notes");
    const site = screen.getByLabelText("Injection site");
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(pain.compareDocumentPosition(s) & follows).toBeTruthy();
    expect(site.compareDocumentPosition(s) & follows).toBeTruthy();
    expect(s.compareDocumentPosition(notes) & follows).toBeTruthy();
  });

  it("on a first shot, says there is no earlier shot and asks no soreness", () => {
    render(<ShotForm onAddShot={vi.fn()} shots={[]} profile={BOTH} />);
    const s = section();
    expect(
      within(s).getByText(
        "No earlier shot logged, so this covers the days before this one.",
        shown,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: /How long was your previous shot sore/ }),
    ).toBeNull();
    expect(
      within(s).getByRole("group", { name: /^Any days your mood or energy felt off\?/ }),
    ).toBeInTheDocument();
  });
});

describe("editing a shot", () => {
  const before: ShotEntry = {
    id: "before",
    date: daysAgo(16),
    injectionSitePosition: "left",
    injectionSite: "glute",
    afterSoreness: "several-days",
    afterLump: false,
  };
  const edited: ShotEntry = {
    id: "edited",
    date: daysAgo(9),
    injectionSitePosition: "right",
    injectionSite: "glute",
    // Its OWN answers: about how THIS shot settled, given when the next shot
    // was logged. Editing it must not show or change them.
    afterSoreness: "week-plus",
    afterLump: true,
  };
  const after: ShotEntry = { id: "after", date: daysAgo(2) };
  const shots = [before, edited, after];

  it("asks about the shot before, the same as logging", () => {
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={vi.fn()}
        editingShot={edited}
        shots={shots}
      />,
    );
    expect(screen.queryByText("How this shot settled")).toBeNull();
    const s = section();
    expect(within(s).getByText(line(daysAgo(16), daysAgo(9)), shown)).toBeInTheDocument();
    const sore = within(s).getByRole("group", {
      name: "How long was your previous shot sore? Previous shot was in your left glute.",
    });
    // Seeded from the PREVIOUS shot's record, not this one's.
    expect(within(sore).getByRole("radio", { name: "Several days" })).toBeChecked();
    expect(within(sore).getByRole("radio", { name: "A week or more" })).not.toBeChecked();
    const lump = within(s).getByRole("group", { name: /^Any lump from it/ });
    expect(within(lump).getByRole("radio", { name: "No" })).toBeChecked();
  });

  it("saves the answers onto the shot before, and keeps this shot's own", () => {
    const onUpdateShot = updated();
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        editingShot={edited}
        shots={shots}
      />,
    );
    const s = section();
    fireEvent.click(within(s).getByRole("radio", { name: "A day or two" }));
    fireEvent.click(within(s).getByRole("radio", { name: "Yes" }));
    save();
    expect(onUpdateShot).toHaveBeenCalledTimes(1);
    const [saved, previous] = onUpdateShot.mock.calls[0] as unknown as [
      ShotEntry,
      unknown,
    ];
    expect(saved.id).toBe("edited");
    expect(saved.afterSoreness).toBe("week-plus");
    expect(saved.afterLump).toBe(true);
    expect(previous).toEqual({
      id: "before",
      afterSoreness: "day-or-two",
      afterLump: true,
    });
  });

  it("touches the shot before only when its answers changed", () => {
    const onUpdateShot = updated();
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        editingShot={edited}
        shots={shots}
      />,
    );
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "fine" },
    });
    save();
    expect(onUpdateShot.mock.calls[0]).toHaveLength(1);
    const saved = onUpdateShot.mock.calls[0][0] as unknown as ShotEntry;
    expect(saved.afterSoreness).toBe("week-plus");
    expect(saved.afterLump).toBe(true);
  });

  it("can clear the shot before's answers", () => {
    const onUpdateShot = updated();
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        editingShot={edited}
        shots={shots}
      />,
    );
    fireEvent.click(
      within(section()).getByRole("button", { name: "Clear how it settled" }),
    );
    save();
    expect(onUpdateShot.mock.calls[0][1]).toEqual({
      id: "before",
      afterSoreness: undefined,
      afterLump: undefined,
    });
  });

  it("on the first shot, asks no soreness and keeps its own answers", () => {
    const onUpdateShot = updated();
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        editingShot={before}
        shots={shots}
      />,
    );
    expect(
      within(section()).getByText(
        "No earlier shot logged, so this covers the days before this one.",
        shown,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: /How long was your previous shot sore/ }),
    ).toBeNull();
    save();
    const [saved, previous] = onUpdateShot.mock.calls[0] as unknown as [
      ShotEntry,
      unknown,
    ];
    expect(previous).toBeUndefined();
    expect(saved.afterSoreness).toBe("several-days");
    expect(saved.afterLump).toBe(false);
  });

  it("asks nothing about a same-day previous shot (a split dose)", () => {
    const am: ShotEntry = { id: "am", date: daysAgo(9), time: "08:00", injectionSite: "thigh" };
    const pm: ShotEntry = { id: "pm", date: daysAgo(9), time: "20:00", injectionSite: "thigh" };
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={vi.fn()}
        editingShot={pm}
        shots={[am, pm]}
      />,
    );
    expect(
      screen.queryByRole("group", { name: /How long was your previous shot sore/ }),
    ).toBeNull();
  });
});

describe("a parked edit", () => {
  it("restores an answer about the shot before, and saves it there", () => {
    const before: ShotEntry = { id: "before", date: daysAgo(16), injectionSite: "glute" };
    const edited: ShotEntry = { id: "edited", date: daysAgo(9), afterSoreness: "week-plus" };
    const liveDraftRef = { current: null as ShotDraft | null };
    const first = render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={vi.fn()}
        editingShot={edited}
        shots={[before, edited]}
        liveDraftRef={liveDraftRef}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Several days" }));
    const parked = liveDraftRef.current;
    expect(parked?.settledSubjectId).toBe("before");
    first.unmount();

    const onUpdateShot = updated();
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        editingShot={edited}
        shots={[before, edited]}
        draft={parked}
      />,
    );
    expect(screen.getByRole("radio", { name: "Several days" })).toBeChecked();
    save();
    const [saved, previous] = onUpdateShot.mock.calls[0];
    expect(saved.afterSoreness).toBe("week-plus");
    expect(previous).toEqual({
      id: "before",
      afterSoreness: "several-days",
      afterLump: undefined,
    });
  });
});
