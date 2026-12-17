// The opt-in Bleeding and Cramping fields, across every surface they touch:
// the log sheet, History rows and filters, and Settings.
import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ShotForm, type SaveOutcome, type ShotDraft } from "../ShotForm";
import { ShotListItem } from "../ShotListItem";
import { HistoryView } from "../HistoryView";
import { OptionalFieldsSettings } from "../OptionalFieldsSettings";
import { OptionalFieldsNote } from "../OptionalFieldsNote";
import { ProfileProvider } from "../../context/ProfileContext";
import { ShotsProvider } from "../../context/ShotsContext";
import { STORAGE_KEYS } from "../../storageKeys";
import {
  emptyHistoryQuery,
  type HistoryQuery,
} from "../../utils/historyQuery";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { expectFocusSettled, withFocusGuard } from "../../test/focus";

beforeEach(() => localStorage.clear());

const BOTH: Partial<Profile> = { bleedingOn: true, crampingOn: true };
const group = (name: RegExp) => screen.getByRole("group", { name });
const queryGroup = (name: RegExp) => screen.queryByRole("group", { name });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save shot" }));
const added = () =>
  vi.fn((shot: ShotEntry): SaveOutcome => (shot ? "saved" : "ignored"));

describe("log sheet", () => {
  it("asks nothing while both fields are off", () => {
    render(<ShotForm onAddShot={vi.fn()} profile={{}} />);
    expect(queryGroup(/^Bleeding/)).toBeNull();
    expect(queryGroup(/^Cramping/)).toBeNull();
    expect(screen.queryByText(/bleeding|cramping/i)).toBeNull();
  });

  it("asks one field as its own question, window in the legend", () => {
    render(<ShotForm onAddShot={vi.fn()} profile={{ crampingOn: true }} />);
    expect(group(/^Cramping Since your previous shot$/)).toBeInTheDocument();
    expect(queryGroup(/^Bleeding/)).toBeNull();
    // Not grouped: one question needs no heading of its own.
    expect(document.querySelector(".optional-fields")).toBeNull();
  });

  it("groups both under one heading, each legend still naming the window", () => {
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
    const section = document.querySelector(".optional-fields")!;
    expect(
      within(section as HTMLElement).getByRole("heading", {
        name: "Since your previous shot",
      }),
    ).toBeInTheDocument();
    expect(group(/^Bleeding From your previous shot/)).toBeInTheDocument();
    expect(group(/^Cramping From your previous shot/)).toBeInTheDocument();
  });

  it("uses the name the user chose", () => {
    render(
      <ShotForm
        onAddShot={vi.fn()}
        profile={{ bleedingOn: true, bleedingName: "period" }}
      />,
    );
    expect(group(/^Period/)).toBeInTheDocument();
    expect(queryGroup(/^Bleeding/)).toBeNull();
  });

  it("saves the answers, and leaves unanswered ones undefined, not none", () => {
    const onAddShot = added();
    render(<ShotForm onAddShot={onAddShot} profile={BOTH} />);
    fireEvent.click(within(group(/^Bleeding/)).getByRole("radio", { name: "Spotting" }));
    save();
    const shot = onAddShot.mock.calls[0][0];
    expect(shot.bleeding).toBe("spotting");
    expect(shot).not.toHaveProperty("cramping", "none");
    expect(shot.cramping).toBeUndefined();
  });

  it("Clear returns to unanswered and hands focus back to its group", () => {
    const onAddShot = added();
    render(<ShotForm onAddShot={onAddShot} profile={BOTH} />);
    const cramping = group(/^Cramping/);
    fireEvent.click(within(cramping).getByRole("radio", { name: "Severe" }));
    const clear = screen.getByRole("button", { name: "Clear cramping" });
    clear.focus();
    withFocusGuard("Clear cramping", () => fireEvent.click(clear));
    expect(screen.queryByRole("button", { name: "Clear cramping" })).toBeNull();
    expect(document.activeElement).toBe(
      within(group(/^Cramping/)).getByRole("radio", { name: "None" }),
    );
    save();
    expect(onAddShot.mock.calls[0][0].cramping).toBeUndefined();
  });

  it("chips are neutral, never the pain ramp", () => {
    render(<ShotForm onAddShot={vi.fn()} profile={BOTH} />);
    const heavy = within(group(/^Bleeding/))
      .getByRole("radio", { name: "Heavy" })
      .closest("label")!;
    expect(heavy).toHaveClass("pain-chip--neutral");
    expect(heavy.className).not.toMatch(/pain-chip--(severe|moderate|mild)/);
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
    fireEvent.click(within(group(/^Bleeding/)).getByRole("radio", { name: "Light" }));
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-08-12" },
    });
    expect(queryGroup(/^Bleeding/)).toBeNull();
    // Back to a real window: the old pick does not reappear.
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-08-19" },
    });
    expect(
      within(group(/^Bleeding/)).getByRole("radio", { name: "Light" }),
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
    expect(queryGroup(/^Bleeding/)).toBeNull();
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
    fireEvent.click(within(group(/^Cramping/)).getByRole("radio", { name: "Mild" }));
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

  it("rows show answers only for fields that are on, in the user's word", () => {
    const { rerender } = render(<ShotListItem shot={shot} profile={{}} />);
    expect(screen.queryByText(/light|cramping/i)).toBeNull();
    rerender(
      <ShotListItem
        shot={shot}
        profile={{ ...BOTH, bleedingName: "period" }}
      />,
    );
    expect(
      screen.getByText("Period: light. Cramping: none."),
    ).toBeInTheDocument();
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
    expect(screen.queryByLabelText("Bleeding")).toBeNull();
    rerender(<Harness profile={{ bleedingOn: true }} />);
    expect(screen.getByLabelText("Bleeding")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cramping")).toBeNull();
  });

  it("a filter set before the field was switched off stops narrowing the list", () => {
    const { rerender } = render(<Harness profile={{ bleedingOn: true }} />);
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    fireEvent.change(screen.getByLabelText("Bleeding"), {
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
      "Track cramping with your shots, with or without a period",
    );
    expect(screen.queryByText("What should it be called?")).toBeNull();
  });

  it("turning one on stores it and offers names", () => {
    renderPanel();
    fireEvent.click(toggle("Bleeding"));
    expect(storedProfile().bleedingOn).toBe(true);
    const names = group(/What should it be called/);
    expect(
      within(names).getByRole("radio", { name: "Bleeding" }),
    ).toBeChecked();
    fireEvent.click(within(names).getByRole("radio", { name: "Period" }));
    expect(storedProfile().bleedingName).toBe("Period");
    // The switch follows the name, so the row always says what it controls.
    expect(toggle("Period")).toBeInTheDocument();
  });

  it("Something else stays picked while its box is empty, and stores what is typed", () => {
    renderPanel();
    fireEvent.click(toggle("Cramping"));
    fireEvent.click(screen.getByRole("radio", { name: "Something else" }));
    const box = screen.getByLabelText("Your word for it");
    expect(screen.getByRole("radio", { name: "Something else" })).toBeChecked();
    fireEvent.change(box, { target: { value: "  aches " } });
    expect(storedProfile().crampingName).toBe("aches");
    expect(toggle("Aches")).toBeInTheDocument();
  });

  it("turning off keeps every answer and says so", () => {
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
    expect(screen.getByRole("status")).toHaveTextContent(
      "Answers from 2 shots are still on this device",
    );
  });

  it("erasing is a separate, confirmed step that removes only that field", async () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: "2026-06-01", bleeding: "light", cramping: "mild", notes: "kept" },
      ]),
    );
    renderPanel();
    expect(
      screen.queryByRole("button", { name: /Erase cramping answers/ }),
    ).toBeInTheDocument();
    const link = screen.getByRole("button", { name: /Erase bleeding answers/ });
    link.focus();
    fireEvent.click(link);
    const dialog = screen.getByRole("dialog", { name: "Erase bleeding answers?" });
    // Keeping is the default, and changes nothing.
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep them" }));
    expect(storedShots()[0].bleeding).toBe("light");

    fireEvent.click(screen.getByRole("button", { name: /Erase bleeding answers/ }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Erase" }),
    );
    const [s] = storedShots();
    expect(s).not.toHaveProperty("bleeding");
    expect(s.cramping).toBe("mild");
    expect(s.notes).toBe("kept");
    // The link removed itself with nothing left to erase; focus goes to the
    // field's own switch, never <body>.
    expect(
      screen.queryByRole("button", { name: /Erase bleeding answers/ }),
    ).toBeNull();
    await expectFocusSettled("after erasing");
    expect(document.activeElement).toBe(toggle("Bleeding"));
  });
});

describe("Home note", () => {
  it("does not name the subject", () => {
    render(<OptionalFieldsNote onShow={vi.fn()} onDismiss={vi.fn()} />);
    const note = screen.getByRole("region", { name: "Optional logging fields" });
    expect(note.textContent).not.toMatch(/bleed|cramp|period|spotting/i);
    expect(note).toHaveTextContent("They stay off unless you turn them on.");
  });
});
