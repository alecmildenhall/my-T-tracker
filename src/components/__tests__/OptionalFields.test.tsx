// The opt-in Bleeding and Cramping fields, across every surface they touch:
// the log sheet, History rows and filters, and Settings.
import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ShotForm, type SaveOutcome, type ShotDraft } from "../ShotForm";
import { ShotListItem } from "../ShotListItem";
import { HistoryView } from "../HistoryView";
import { OptionalFieldsSettings } from "../OptionalFieldsSettings";
import { ProfileProvider } from "../../context/ProfileContext";
import { ShotsProvider } from "../../context/ShotsContext";
import { STORAGE_KEYS } from "../../storageKeys";
import {
  emptyHistoryQuery,
  type HistoryQuery,
} from "../../utils/historyQuery";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { withFocusGuard } from "../../test/focus";

beforeEach(() => localStorage.clear());

const BOTH: Partial<Profile> = { bleedingOn: true, crampingOn: true };
const group = (name: RegExp) => screen.getByRole("group", { name });
/** The opt-in question, and never "Bleeding at the shot site", which is always
 *  on the sheet. */
const PERIOD = /^Any menstrual bleeding since your previous shot\? /;
const queryGroup = (name: RegExp) => screen.queryByRole("group", { name });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save shot" }));
const added = () =>
  vi.fn((shot: ShotEntry): SaveOutcome => (shot ? "saved" : "ignored"));

describe("log sheet", () => {
  it("asks nothing while both fields are off", () => {
    render(<ShotForm onAddShot={vi.fn()} profile={{}} />);
    expect(queryGroup(PERIOD)).toBeNull();
    expect(queryGroup(/^Any pelvic cramping/)).toBeNull();
    // Bleeding at the shot site is a question about the shot, always asked.
    expect(
      screen.queryByText((text) =>
        /bleeding|cramping/i.test(text.replace("Bleeding at the shot site", "")),
      ),
    ).toBeNull();
  });

  it("asks one field inside the since-previous section, dates in its name", () => {
    render(<ShotForm onAddShot={vi.fn()} profile={{ crampingOn: true }} />);
    expect(
      group(
        /^Any pelvic cramping since your previous shot\? No earlier shot logged, so this covers the days before this one\.$/,
      ),
    ).toBeInTheDocument();
    expect(queryGroup(PERIOD)).toBeNull();
  });

  it("puts both in the one section, each legend still naming the window", () => {
    render(
      <ShotForm
        onAddShot={vi.fn()}
        profile={BOTH}
        shots={[{ id: "p", date: "2026-08-05" }]}
      />,
    );
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-08-12" },
    });
    const section = screen.getByRole("region", {
      name: "Since your previous shot",
    });
    expect(
      screen.getAllByRole("heading", { name: "Since your previous shot" }),
    ).toHaveLength(1);
    expect(
      within(section).getByRole("group", { name: /^Any menstrual bleeding since your previous shot\? From your previous shot/ }),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole("group", { name: /^Any pelvic cramping since your previous shot\? From your previous shot/ }),
    ).toBeInTheDocument();
  });

  it("always calls it Menstrual bleeding, even if an older build stored a custom name", () => {
    // Renaming was removed: the fields have fixed names.
    render(
      <ShotForm
        onAddShot={vi.fn()}
        profile={{ bleedingOn: true, bleedingName: "period" } as Partial<Profile>}
      />,
    );
    expect(group(PERIOD)).toBeInTheDocument();
    expect(queryGroup(/^Period/)).toBeNull();
  });

  it("saves the answers, and leaves unanswered ones undefined, not none", () => {
    const onAddShot = added();
    render(<ShotForm onAddShot={onAddShot} profile={BOTH} />);
    fireEvent.click(within(group(PERIOD)).getByRole("radio", { name: "Spotting" }));
    save();
    const shot = onAddShot.mock.calls[0][0];
    expect(shot.bleeding).toBe("spotting");
    expect(shot).not.toHaveProperty("cramping", "none");
    expect(shot.cramping).toBeUndefined();
  });

  it("Clear returns to unanswered and hands focus back to its group", () => {
    const onAddShot = added();
    render(<ShotForm onAddShot={onAddShot} profile={BOTH} />);
    const cramping = group(/^Any pelvic cramping/);
    fireEvent.click(within(cramping).getByRole("radio", { name: "Severe" }));
    const clear = screen.getByRole("button", { name: "Clear pelvic cramping" });
    clear.focus();
    withFocusGuard("Clear pelvic cramping", () => fireEvent.click(clear));
    expect(screen.queryByRole("button", { name: "Clear pelvic cramping" })).toBeNull();
    expect(document.activeElement).toBe(
      within(group(/^Any pelvic cramping/)).getByRole("radio", { name: "None" }),
    );
    save();
    expect(onAddShot.mock.calls[0][0].cramping).toBeUndefined();
  });

  it("chips deepen with the amount in the app's own teal, never a warning color", () => {
    render(<ShotForm onAddShot={vi.fn()} profile={BOTH} />);
    // The colors behind the classes are pinned in themeTokens.test.ts.
    for (const [question, answers] of [
      [PERIOD, ["None", "Spotting", "Light", "Heavy"]],
      [/^Any pelvic cramping/, ["None", "Mild", "Moderate", "Severe"]],
    ] as const) {
      answers.forEach((name, i) =>
        expect(
          within(group(question)).getByRole("radio", { name }).closest("label"),
          name,
        ).toHaveClass(`amount--${i}`),
      );
    }
  });

  it("is not asked after a same-day previous shot, and a pick is cleared", () => {
    const onAddShot = added();
    render(
      <ShotForm
        onAddShot={onAddShot}
        profile={BOTH}
        shots={[{ id: "prev", date: "2026-08-12" }]}
      />,
    );
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-08-19" },
    });
    fireEvent.click(within(group(PERIOD)).getByRole("radio", { name: "Light" }));
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-08-12" },
    });
    expect(queryGroup(PERIOD)).toBeNull();
    // Back to a real window: the old pick does not reappear.
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-08-19" },
    });
    expect(
      within(group(PERIOD)).getByRole("radio", { name: "Light" }),
    ).not.toBeChecked();
    save();
    expect(onAddShot.mock.calls[0][0].bleeding).toBeUndefined();
  });

  it("editing with the field OFF keeps the stored answer: off never deletes", () => {
    // updateShot replaces the entry wholesale, so a field the form does not
    // show still has to be written back.
    const onUpdateShot = vi.fn((shot: ShotEntry): SaveOutcome =>
      shot ? "saved" : "ignored",
    );
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        profile={{}}
        editingShot={{
          id: "a",
          date: "2026-08-05",
          bleeding: "heavy",
          cramping: "mild",
        }}
      />,
    );
    expect(queryGroup(PERIOD)).toBeNull();
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "typo fixed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update shot" }));
    const shot = onUpdateShot.mock.calls[0][0];
    expect(shot.bleeding).toBe("heavy");
    expect(shot.cramping).toBe("mild");
    expect(shot.notes).toBe("typo fixed");
  });

  it("a new shot saves nothing for a field that is off, even from a parked draft", () => {
    const onAddShot = added();
    render(
      <ShotForm
        onAddShot={onAddShot}
        profile={{}}
        draft={{
          date: "2026-08-05",
          dateBaseline: "2026-08-05",
          plannedFor: "",
          plannedBaseline: "",
          time: "",
          doseMg: "",
          injectionSite: "",
          injectionSitePosition: "",
          testosteroneEster: "",
          carrierOil: "",
          pain: "",
          siteBleed: "",
          offDays: "",
          afterSoreness: "",
          afterLump: "",
          afterSorenessBaseline: "",
          afterLumpBaseline: "",
          bleeding: "heavy",
          cramping: "",
          settledSubjectId: undefined,
          notes: "parked",
        }}
      />,
    );
    save();
    expect(onAddShot.mock.calls[0][0].bleeding).toBeUndefined();
  });

  it("an answer typed into the sheet counts as unsaved input", () => {
    const live = React.createRef<ShotDraft>();
    render(
      <ShotForm onAddShot={vi.fn()} profile={BOTH} liveDraftRef={live} />,
    );
    expect(live.current).toBeNull();
    fireEvent.click(within(group(/^Any pelvic cramping/)).getByRole("radio", { name: "Mild" }));
    expect(live.current?.cramping).toBe("mild");
  });
});

describe("History", () => {
  const shot: ShotEntry = {
    id: "a",
    date: "2026-06-01",
    bleeding: "light",
    cramping: "none",
  };

  it("rows show answers only for fields that are on", () => {
    const { rerender } = render(<ShotListItem shot={shot} profile={{}} />);
    expect(screen.queryByText(/light|cramping/i)).toBeNull();
    rerender(<ShotListItem shot={shot} profile={BOTH} />);
    expect(
      screen.getByText("Light menstrual bleeding and no cramping."),
    ).toBeInTheDocument();
  });

  // Everything else on the row is a sentence, so "Bleeding: none. Cramping:
  // mild." read out of place (Alec, 2026-12-25). It says which bleeding, since
  // the sentence before it can be about the shot site's.
  it.each<[Partial<ShotEntry>, string]>([
    [{ bleeding: "none", cramping: "mild" }, "Mild cramping and no spotting or menstrual bleeding."],
    [{ bleeding: "none", cramping: "none" }, "No spotting, menstrual bleeding or cramping."],
    [{ bleeding: "spotting", cramping: "severe" }, "Spotting and severe cramping."],
    [{ bleeding: "heavy" }, "Heavy menstrual bleeding."],
    [{ cramping: "none" }, "No cramping."],
    [{ siteBleed: "drop", bleeding: "none" }, "Bled a drop at the shot site. No spotting or menstrual bleeding."],
  ])("rows say the answers as a sentence: %j", (answers, line) => {
    render(<ShotListItem shot={{ id: "a", date: "2026-06-01", ...answers }} profile={BOTH} />);
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  const shots: ShotEntry[] = [
    shot,
    { id: "b", date: "2026-06-08", bleeding: "heavy" },
    { id: "c", date: "2026-06-15" },
  ];
  const Harness = ({ profile }: { profile: Partial<Profile> }) => {
    const [query, setQuery] = useState<HistoryQuery>(emptyHistoryQuery);
    return (
      <HistoryView
        shots={shots}
        query={query}
        onQueryChange={setQuery}
        onEditShot={vi.fn()}
        onDeleteShot={vi.fn(() => true)}
        profile={profile}
      />
    );
  };

  it("offers a filter only for fields that are on", () => {
    const { rerender } = render(<Harness profile={{}} />);
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    expect(screen.queryByLabelText("Menstrual bleeding")).toBeNull();
    rerender(<Harness profile={{ bleedingOn: true }} />);
    expect(screen.getByLabelText("Menstrual bleeding")).toBeInTheDocument();
    expect(screen.queryByLabelText("Pelvic cramping")).toBeNull();
  });

  it("a filter set before the field was switched off stops narrowing the list", () => {
    const { rerender } = render(<Harness profile={{ bleedingOn: true }} />);
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    fireEvent.change(screen.getByLabelText("Menstrual bleeding"), {
      target: { value: "heavy" },
    });
    expect(screen.getByText("Showing 1 of 1 shot")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Filters, 1 active/ })).toBeInTheDocument();
    rerender(<Harness profile={{}} />);
    expect(screen.getByText("Showing 3 of 3 shots")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Filters, 1 active/ })).toBeNull();
  });
});

describe("Settings", () => {
  const storedProfile = () =>
    JSON.parse(localStorage.getItem(STORAGE_KEYS.profile) ?? "{}");
  const storedShots = (): ShotEntry[] =>
    JSON.parse(localStorage.getItem(STORAGE_KEYS.shots) ?? "[]");
  const renderPanel = () =>
    render(
      <ShotsProvider>
        <ProfileProvider>
          <OptionalFieldsSettings />
        </ProfileProvider>
      </ShotsProvider>,
    );
  const toggle = (name: string) => screen.getByRole("switch", { name });

  it("starts with both switches off", () => {
    renderPanel();
    expect(toggle("Bleeding")).toHaveAttribute("aria-checked", "false");
    expect(toggle("Cramping")).toHaveAttribute("aria-checked", "false");
    expect(toggle("Cramping")).toHaveAccessibleDescription(
      "Pelvic cramping",
    );
    expect(screen.queryByText("What should it be called?")).toBeNull();
  });

  it("turning one on stores it, and offers nothing to rename", () => {
    renderPanel();
    fireEvent.click(toggle("Bleeding"));
    expect(storedProfile().bleedingOn).toBe(true);
    expect(toggle("Bleeding")).toHaveAttribute("aria-checked", "true");
    // The names are fixed: no name choice and no text box.
    expect(screen.queryByText(/What should it be called/)).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("flips from the switch only, never from a tap on the words", () => {
    renderPanel();
    // Checked after each tap: two flips would cancel out and look like none.
    for (const words of ["Cramping", "Pelvic cramping"]) {
      fireEvent.click(screen.getByText(words));
      expect(toggle("Cramping")).toHaveAttribute("aria-checked", "false");
    }
    fireEvent.click(toggle("Cramping"));
    expect(toggle("Cramping")).toHaveAttribute("aria-checked", "true");
  });

  it("turning off keeps every answer, and says nothing about it", () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: "2026-06-01", bleeding: "light" },
        { id: "b", date: "2026-06-08", bleeding: "none" },
      ]),
    );
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ bleedingOn: true }),
    );
    renderPanel();
    fireEvent.click(toggle("Bleeding"));
    expect(storedProfile().bleedingOn).toBe(false);
    expect(storedShots().map((s) => s.bleeding)).toEqual(["light", "none"]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("offers no way to erase answers", () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: "2026-06-01", bleeding: "light", cramping: "mild" },
      ]),
    );
    renderPanel();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/erase/i)).toBeNull();
  });
});
