// Edge cases for the "Since your previous shot" section (PR 46): deleted
// shots, re-dating, split doses, parked edits, refused saves, and the round
// trip through export and import. Each states what SHOULD happen.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { renderHook, act } from "@testing-library/react";
import { ShotForm, type SaveOutcome, type ShotDraft } from "../ShotForm";
import { ShotDetailsSheet } from "../ShotDetailsSheet";
import { useShots } from "../../hooks/useShots";
import type { ShotEntry } from "../../types/shot";
import { todayLocalISO } from "../../utils/datetime";
import { addDaysCivil } from "../../utils/schedule";
import { toJson, toCsv } from "../../utils/exportData";
import { parseBackup } from "../../utils/importData";
import { STORAGE_KEYS } from "../../storageKeys";

beforeEach(() => localStorage.clear());

const daysAgo = (n: number) => addDaysCivil(todayLocalISO(), -n);
const updated = () =>
  vi.fn<(shot: ShotEntry, previous?: unknown) => SaveOutcome>(() => "saved");
const sore = () =>
  screen.queryByRole("group", { name: /How long was your previous shot sore/ });
const update = () =>
  fireEvent.click(screen.getByRole("button", { name: "Update shot" }));

describe("deleted shots", () => {
  it("re-asks about the new previous shot when the one asked about is deleted mid-edit", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(30), injectionSite: "thigh", afterSoreness: "none" };
    const b: ShotEntry = { id: "b", date: daysAgo(20), injectionSite: "glute" };
    const c: ShotEntry = { id: "c", date: daysAgo(10) };
    const onUpdateShot = updated();
    const { rerender } = render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[a, b, c]} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Several days" }));
    // Another tab deletes b.
    rerender(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[a, c]} />,
    );
    // Now about a, seeded from a's own answer, not carrying the tap about b.
    expect(screen.getByText("Previous shot was in your thigh.")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Not sore" })).toBeChecked();
    update();
    expect(onUpdateShot.mock.calls[0]).toHaveLength(1);
  });

  it("does not write a parked answer onto a different shot after its subject is deleted", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(30), afterSoreness: "none" };
    const b: ShotEntry = { id: "b", date: daysAgo(20) };
    const c: ShotEntry = { id: "c", date: daysAgo(10) };
    const live = { current: null as ShotDraft | null };
    const first = render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={vi.fn()} editingShot={c} shots={[a, b, c]} liveDraftRef={live} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "A week or more" }));
    const parked = live.current;
    first.unmount();

    const onUpdateShot = updated();
    render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[a, c]} draft={parked} />,
    );
    expect(screen.getByRole("radio", { name: "Not sore" })).toBeChecked();
    update();
    expect(onUpdateShot.mock.calls[0]).toHaveLength(1);
  });

  it("asks nothing when the only earlier shot is deleted mid-edit", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(20) };
    const c: ShotEntry = { id: "c", date: daysAgo(10) };
    const onUpdateShot = updated();
    const { rerender } = render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[a, c]} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Several days" }));
    rerender(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[c]} />,
    );
    expect(sore()).toBeNull();
    expect(
      screen.getByText("No earlier shot logged, so this covers the days before this one.", {
        ignore: ".visually-hidden",
      }),
    ).toBeTruthy();
    update();
    expect(onUpdateShot.mock.calls[0]).toHaveLength(1);
  });

  it("See this shot sends Add to whichever shot now follows, after one is deleted", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(30) };
    const c: ShotEntry = { id: "c", date: daysAgo(10) };
    const onEdit = vi.fn();
    render(
      <ShotDetailsSheet shot={a} shots={[a, c]} today={todayLocalISO()} onClose={vi.fn()} onEdit={onEdit} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add how long was it sore/ }));
    expect(onEdit).toHaveBeenCalledWith("soreness", expect.objectContaining({ id: "c" }));
  });
});

describe("re-dating while editing", () => {
  it("drops the question when the shot is moved before every other shot", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(20) };
    const c: ShotEntry = { id: "c", date: daysAgo(10) };
    const onUpdateShot = updated();
    render(<ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[a, c]} />);
    fireEvent.click(screen.getByRole("radio", { name: "Several days" }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: daysAgo(25) } });
    expect(sore()).toBeNull();
    update();
    expect(onUpdateShot.mock.calls[0]).toHaveLength(1);
  });

  it("does not carry a tap onto the new previous shot when re-dated past another", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(30), afterSoreness: "day-or-two" };
    const b: ShotEntry = { id: "b", date: daysAgo(20) };
    const c: ShotEntry = { id: "c", date: daysAgo(10) };
    const onUpdateShot = updated();
    render(<ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={c} shots={[a, b, c]} />);
    fireEvent.click(screen.getByRole("radio", { name: "A week or more" })); // about b
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: daysAgo(25) } });
    // Now about a, showing a's own answer.
    expect(screen.getByRole("radio", { name: "A day or two" })).toBeChecked();
    update();
    expect(onUpdateShot.mock.calls[0]).toHaveLength(1);
  });
});

describe("a refused save", () => {
  it("changes neither shot when storage refuses an edit that answers the shot before", () => {
    const { result } = renderHook(() => useShots());
    const before: ShotEntry = { id: "b", date: "2026-07-01" };
    const edited: ShotEntry = { id: "e", date: "2026-07-08", notes: "old" };
    act(() => {
      result.current.addShot(before);
      result.current.addShot(edited);
    });
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    let ok = true;
    act(() => {
      ok = result.current.updateShot("e", { ...edited, notes: "new" }, {
        id: "b",
        afterSoreness: "several-days",
        afterLump: true,
      });
    });
    spy.mockRestore();
    expect(ok).toBe(false);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.shots) as string) as ShotEntry[];
    expect(stored.find((s) => s.id === "b")).not.toHaveProperty("afterSoreness");
    expect(stored.find((s) => s.id === "e")?.notes).toBe("old");
    // And the in-memory list did not move either.
    expect(result.current.shots.find((s) => s.id === "b")).not.toHaveProperty("afterSoreness");
  });
});

describe("export and import", () => {
  it("keeps an answer given from an edit on the shot it describes, through JSON and CSV", () => {
    const { result } = renderHook(() => useShots());
    const before: ShotEntry = { id: "b", date: "2026-07-01", injectionSite: "glute" };
    const edited: ShotEntry = { id: "e", date: "2026-07-08", afterSoreness: "none" };
    act(() => {
      result.current.addShot(before);
      result.current.addShot(edited);
    });
    act(() => {
      result.current.updateShot("e", edited, { id: "b", afterSoreness: "week-plus", afterLump: true });
    });
    const shots = result.current.shots;

    const back = parseBackup(toJson(shots));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.shots.find((s) => s.id === "b")).toMatchObject({ afterSoreness: "week-plus", afterLump: true });
    expect(back.shots.find((s) => s.id === "e")).toMatchObject({ afterSoreness: "none" });
    expect(back.shots.find((s) => s.id === "e")).not.toHaveProperty("afterLump");

    const csv = toCsv(shots).split("\r\n");
    const header = csv[0].split(",");
    const col = (row: string, name: string) => row.split(",")[header.indexOf(name)];
    const rowB = csv.find((r) => r.startsWith("2026-07-01"))!;
    const rowE = csv.find((r) => r.startsWith("2026-07-08"))!;
    expect(header).toContain("afterSoreness");
    // The CSV writes the words a provider reads, on the shot they describe.
    expect(col(rowB, "afterSoreness")).toBe("Sore for a week or more");
    expect(col(rowE, "afterSoreness")).not.toBe("Sore for a week or more");
    expect(col(rowE, "afterSoreness")).not.toBe("");
  });
});

describe("no data", () => {
  it("a first shot in an empty app shows the section without soreness, and saves", () => {
    const onAddShot = vi.fn((): SaveOutcome => "saved");
    render(<ShotForm onAddShot={onAddShot} shots={[]} />);
    const s = screen.getByRole("region", { name: "Since your previous shot" });
    expect(within(s).queryByRole("group", { name: /sore/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save shot" }));
    expect(onAddShot).toHaveBeenCalledTimes(1);
    expect(onAddShot.mock.calls[0]).toHaveLength(1);
  });
});

describe("split doses: each shot asks about the one logged right before it", () => {
  // Decided by Alec 2026-12-18: n-1. Shot x, then two shots on one later day.
  // The first half asks about x, whether logged or edited. The second half's
  // previous shot is the first half, the same day, so it asks nothing.
  const x: ShotEntry = { id: "x", date: daysAgo(20), injectionSite: "glute" };
  const first: ShotEntry = { id: "first", date: daysAgo(13), injectionSite: "thigh" };
  const second: ShotEntry = { id: "second", date: daysAgo(13), injectionSite: "arm" };

  it("editing the first half asks about the shot before the pair", () => {
    render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={updated()} editingShot={first} shots={[x, first, second]} />,
    );
    expect(sore()).not.toBeNull();
    expect(screen.getByText("Previous shot was in your glute.")).toBeTruthy();
  });

  it("saving that edit writes the answer onto the shot before the pair", () => {
    const onUpdateShot = updated();
    render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={first} shots={[x, first, second]} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Several days" }));
    update();
    expect(onUpdateShot.mock.calls[0][1]).toEqual(
      expect.objectContaining({ id: "x", afterSoreness: "several-days" }),
    );
  });

  it("editing the second half asks nothing about the previous shot", () => {
    render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={updated()} editingShot={second} shots={[x, first, second]} />,
    );
    expect(sore()).toBeNull();
  });

  it("goes by time of day when the halves have times", () => {
    const pm: ShotEntry = { id: "pm", date: daysAgo(13), time: "20:00", injectionSite: "arm" };
    const am: ShotEntry = { id: "am", date: daysAgo(13), time: "08:00", injectionSite: "thigh" };
    render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={updated()} editingShot={am} shots={[x, pm, am]} />,
    );
    expect(screen.getByText("Previous shot was in your glute.")).toBeTruthy();
  });

  it("See this shot on the shot before the pair offers Add, opening the first half", () => {
    const onEdit = vi.fn();
    render(
      <ShotDetailsSheet shot={x} shots={[x, first, second]} today={todayLocalISO()} onClose={vi.fn()} onEdit={onEdit} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add how long was it sore/ }));
    expect(onEdit).toHaveBeenCalledWith("soreness", expect.objectContaining({ id: "first" }));
  });

  it("See this shot on the first half offers no soreness Add, since only a same-day shot follows", () => {
    render(
      <ShotDetailsSheet shot={first} shots={[x, first, second]} today={todayLocalISO()} onClose={vi.fn()} onEdit={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: /Add how long was it sore/ })).toBeNull();
  });
});

describe("code review fixes (2026-12-18)", () => {
  it("never claims there is no earlier shot while the date is half-typed", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(14) };
    const b: ShotEntry = { id: "b", date: daysAgo(7) };
    render(<ShotForm onAddShot={vi.fn()} onUpdateShot={updated()} editingShot={b} shots={[a, b]} />);
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "" } });
    expect(screen.queryByText(/No earlier shot logged/)).toBeNull();
  });

  it("names the earlier shot even when its stored date is out of range", () => {
    const old: ShotEntry = { id: "old", date: "1850-01-01" };
    render(<ShotForm onAddShot={vi.fn()} shots={[old]} />);
    expect(screen.queryByText(/No earlier shot logged/)).toBeNull();
  });

  it("re-places a split-dose half by the time typed in the form, not the stored one", () => {
    const x: ShotEntry = { id: "x", date: daysAgo(20), injectionSite: "glute" };
    const am: ShotEntry = { id: "am", date: daysAgo(13), time: "08:00" };
    const pm: ShotEntry = { id: "pm", date: daysAgo(13), time: "20:00" };
    render(<ShotForm onAddShot={vi.fn()} onUpdateShot={updated()} editingShot={am} shots={[x, am, pm]} />);
    expect(sore()).not.toBeNull();
    // Moved after the evening shot: its previous shot is now that one, the same day.
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "21:00" } });
    expect(sore()).toBeNull();
  });

  it("does not wipe a soreness answer given elsewhere while the edit sheet was open", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(14) };
    const b: ShotEntry = { id: "b", date: daysAgo(7) };
    const onUpdateShot = updated();
    const { rerender } = render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={b} shots={[a, b]} />,
    );
    // Another tab logs c and answers how b settled.
    const b2: ShotEntry = { ...b, afterSoreness: "several-days", afterLump: true };
    const c: ShotEntry = { id: "c", date: daysAgo(0) };
    rerender(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={b} shots={[a, b2, c]} />,
    );
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "edited" } });
    update();
    const saved = onUpdateShot.mock.calls[0][0];
    expect(saved.afterSoreness).toBe("several-days");
    expect(saved.afterLump).toBe(true);
  });

  it("does not wipe an answer to a switched-off field changed elsewhere while the sheet was open", () => {
    const a: ShotEntry = { id: "a", date: daysAgo(14) };
    const b: ShotEntry = { id: "b", date: daysAgo(7) };
    const onUpdateShot = updated();
    const { rerender } = render(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={b} shots={[a, b]} />,
    );
    // Bleeding is off on this device; an import brings b back with an answer.
    rerender(
      <ShotForm onAddShot={vi.fn()} onUpdateShot={onUpdateShot} editingShot={b} shots={[a, { ...b, bleeding: "light" }]} />,
    );
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "edited" } });
    update();
    expect(onUpdateShot.mock.calls[0][0].bleeding).toBe("light");
  });
});
