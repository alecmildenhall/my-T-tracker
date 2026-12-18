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
