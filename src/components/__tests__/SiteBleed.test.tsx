// "Bleeding at the shot site", across every surface that shows it: the log
// sheet, See this shot and the History filter. Always named for the shot site,
// because the opt-in "Bleeding" question means something else.
import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ShotForm, type SaveOutcome, type ShotDraft } from "../ShotForm";
import { ShotDetailsSheet } from "../ShotDetailsSheet";
import { HistoryView } from "../HistoryView";
import { emptyHistoryQuery, type HistoryQuery } from "../../utils/historyQuery";
import type { ShotEntry } from "../../types/shot";
import type { Profile } from "../../types/profile";
import { withFocusGuard } from "../../test/focus";
import { expectVisibleFocusRing } from "../../test/focusRing";

beforeEach(() => localStorage.clear());

const BOTH: Partial<Profile> = { bleedingOn: true, crampingOn: true };
const NAME = "Bleeding at the shot site";
const group = (name: string | RegExp = NAME) => screen.getByRole("group", { name });
const answer = (name: string, of: string | RegExp = NAME) =>
  within(group(of)).getByRole("radio", { name });
const clear = () => screen.queryByRole("button", { name: "Clear bleeding at the shot site" });
const saved = () => vi.fn((shot: ShotEntry): SaveOutcome => (shot ? "saved" : "ignored"));
const save = () => fireEvent.click(screen.getByRole("button", { name: /^(Save|Update) shot$/ }));

describe("on the log sheet", () => {
  it("is asked right after pain, with three answers and none picked", () => {
    render(<ShotForm onAddShot={vi.fn()} />);
    const pain = group("Injection pain at the shot site");
    expect(pain.compareDocumentPosition(group()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const groups = screen.getAllByRole("group");
    expect(groups.indexOf(group())).toBe(groups.indexOf(pain) + 1);
    const radios = within(group()).getAllByRole("radio");
    expect(radios.map((r) => r.closest("label")!.textContent)).toEqual([
      "None",
      "A drop",
      "More than a drop",
    ]);
    for (const r of radios) expect(r).not.toBeChecked();
    expect(clear()).toBeNull();
  });

  it.each([
    ["None", "none"],
    ["A drop", "drop"],
    ["More than a drop", "more"],
  ])("saves %s", (label, stored) => {
    const onAddShot = saved();
    render(<ShotForm onAddShot={onAddShot} />);
    fireEvent.click(answer(label));
    expect(answer(label)).toBeChecked();
    save();
    expect(onAddShot.mock.calls[0][0].siteBleed).toBe(stored);
  });

  it("saves nothing when it wasn't answered, which is not None", () => {
    const onAddShot = saved();
    render(<ShotForm onAddShot={onAddShot} />);
    save();
    expect(onAddShot.mock.calls[0][0].siteBleed).toBeUndefined();
  });

  it("keeps its answer apart from pain's and from the opt-in Bleeding", () => {
    const onAddShot = saved();
    render(<ShotForm onAddShot={onAddShot} profile={BOTH} />);
    fireEvent.click(answer("None"));
    fireEvent.click(answer("Severe", "Injection pain at the shot site"));
    fireEvent.click(answer("Heavy", /^Any menstrual bleeding/));
    expect(answer("None")).toBeChecked();
    save();
    expect(onAddShot.mock.calls[0][0]).toMatchObject({
      siteBleed: "none",
      pain: "severe",
      bleeding: "heavy",
    });
  });

  it("clears back to not answered, and keeps focus on the question", () => {
    const onAddShot = saved();
    render(<ShotForm onAddShot={onAddShot} />);
    fireEvent.click(answer("More than a drop"));
    clear()!.focus();
    withFocusGuard("clearing bleeding at the shot site", () => fireEvent.click(clear()!));
    expect(answer("None")).toHaveFocus();
    expectVisibleFocusRing("clearing bleeding at the shot site");
    expect(clear()).toBeNull();
    save();
    expect(onAddShot.mock.calls[0][0].siteBleed).toBeUndefined();
  });

  it("goes with Clear form", () => {
    render(<ShotForm onAddShot={vi.fn()} />);
    fireEvent.click(answer("A drop"));
    fireEvent.click(screen.getByRole("button", { name: "Clear form" }));
    expect(answer("A drop")).not.toBeChecked();
  });

  it("counts as unsaved input, and comes back with the draft", () => {
    const live = React.createRef<ShotDraft>();
    const first = render(<ShotForm onAddShot={vi.fn()} liveDraftRef={live} />);
    expect(live.current).toBeNull();
    fireEvent.click(answer("A drop"));
    const draft = live.current!;
    expect(draft.siteBleed).toBe("drop");
    first.unmount();
    render(<ShotForm onAddShot={vi.fn()} draft={draft} />);
    expect(answer("A drop")).toBeChecked();
  });

  const edit = (over: object) => {
    const onUpdateShot = saved();
    render(
      <ShotForm
        onAddShot={vi.fn()}
        onUpdateShot={onUpdateShot}
        editingShot={{ id: "a", date: "2026-08-05", ...over } as ShotEntry}
        shots={[]}
      />,
    );
    return onUpdateShot;
  };

  it("can be added to a shot logged before the question existed", () => {
    const onUpdateShot = edit({ pain: "mild" });
    for (const r of within(group()).getAllByRole("radio")) expect(r).not.toBeChecked();
    fireEvent.click(answer("More than a drop"));
    save();
    expect(onUpdateShot.mock.calls[0][0]).toMatchObject({ pain: "mild", siteBleed: "more" });
  });

  it("keeps the stored answer through an edit", () => {
    const onUpdateShot = edit({ siteBleed: "drop" });
    expect(answer("A drop")).toBeChecked();
    save();
    expect(onUpdateShot.mock.calls[0][0].siteBleed).toBe("drop");
  });

  it("neither shows nor saves back an answer it can't read", () => {
    const onUpdateShot = edit({ siteBleed: "gushing" });
    for (const r of within(group()).getAllByRole("radio")) expect(r).not.toBeChecked();
    save();
    expect(onUpdateShot.mock.calls[0][0].siteBleed).toBeUndefined();
  });
});

describe("the answer buttons", () => {
  // One scale on every "how much" question, so the depth of the color says the
  // amount before the word is read (Alec, 2026-12-25). What each level looks
  // like is pinned in themeTokens.test.ts.
  const daysAgo = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const level = (r: HTMLElement) =>
    Number(r.closest("label")!.className.match(/(?:^|\s)amount--(\d)/)?.[1] ?? NaN);
  const levels = (name: string | RegExp) => within(group(name)).getAllByRole("radio").map(level);

  it("go from gray None to the deepest teal on every amount question", () => {
    render(
      <ShotForm onAddShot={vi.fn()} profile={BOTH} shots={[{ id: "p", date: daysAgo(9) }]} />,
    );
    expect(levels("Injection pain at the shot site")).toEqual([0, 1, 2, 3]);
    expect(levels(NAME)).toEqual([0, 1, 2]);
    expect(levels(/^Any menstrual bleeding/)).toEqual([0, 1, 2, 3]);
    expect(levels(/^Any pelvic cramping/)).toEqual([0, 1, 2, 3]);
    expect(levels(/^How long was your previous shot sore/)).toEqual([0, 1, 2, 3]);
    expect(levels(/^Any lump/)).toEqual([0, 2]);
    // Mood and energy is a pattern, not an amount.
    expect(levels(/^Any days your mood/).every(Number.isNaN)).toBe(true);
  });

  it("mean the same depth when only some soreness answers are offered", () => {
    render(<ShotForm onAddShot={vi.fn()} shots={[{ id: "p", date: daysAgo(4) }]} />);
    expect(levels(/^How long was your previous shot sore/)).toEqual([0, 1, 2]);
  });
});

describe("See this shot", () => {
  const sheet = (over: Partial<ShotEntry>) => {
    const onEdit = vi.fn();
    const shot: ShotEntry = { id: "a", date: "2026-12-01", ...over };
    render(
      <ShotDetailsSheet shot={shot} shots={[shot]} today="2026-12-17" onClose={vi.fn()} onEdit={onEdit} />,
    );
    return onEdit;
  };
  const row = () => screen.getByText(NAME).closest(".shot-details__row")!;

  it("shows the answer under the log sheet's name, after pain", () => {
    sheet({ pain: "mild", siteBleed: "more" });
    expect(row()).toHaveTextContent("More than a drop");
    expect(row().previousElementSibling).toHaveTextContent("Injection pain at the shot site");
  });

  it("offers to add it to a shot that doesn't have it", () => {
    const onEdit = sheet({});
    expect(row()).toHaveTextContent("Not answered");
    fireEvent.click(screen.getByRole("button", { name: "Add bleeding at the shot site" }));
    expect(onEdit).toHaveBeenCalledWith("siteBleed", undefined);
  });

  it("treats an answer it can't read as not answered", () => {
    sheet({ siteBleed: "gushing" as never });
    expect(row()).toHaveTextContent("Not answered");
  });

});

describe("the History filter", () => {
  const Harness = () => {
    const [query, setQuery] = useState<HistoryQuery>(emptyHistoryQuery);
    return (
      <HistoryView
        shots={[
          { id: "a", date: "2026-06-01", siteBleed: "more", notes: "bled a lot" },
          { id: "b", date: "2026-06-08", siteBleed: "none" },
          { id: "c", date: "2026-06-15" },
        ]}
        query={query}
        onQueryChange={setQuery}
        onEditShot={vi.fn()}
        onDeleteShot={vi.fn(() => true)}
      />
    );
  };

  it("finds shots by answer, counts itself, and goes with Clear all", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    const select = screen.getByLabelText(NAME) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      "Any",
      "None",
      "A drop",
      "More than a drop",
    ]);
    fireEvent.change(select, { target: { value: "more" } });
    expect(screen.getByText("Showing 1 of 1 shot")).toBeInTheDocument();
    expect(screen.getByText("bled a lot")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters, 1 active" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Clear all/ }));
    expect(select.value).toBe("");
    expect(screen.getByText("Showing 3 of 3 shots")).toBeInTheDocument();
  });
});
