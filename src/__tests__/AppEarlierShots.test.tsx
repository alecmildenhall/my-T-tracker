// Someone logs shots first and sets a schedule later. Trends asks for the
// schedule, and their earlier shots can use it, only if they say so.
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import type { ShotEntry } from "../types/shot";
import { STORAGE_KEYS } from "../storageKeys";
import { addDaysCivil } from "../utils/schedule";
import { todayLocalISO } from "../utils/datetime";
import { weekdayOf, WEEKDAYS } from "../utils/weekday";
import { expectFocusSettled } from "../test/focus";

const today = todayLocalISO();
const ago = (n: number) => addDaysCivil(today, -n);
const day = weekdayOf(today)!;
const nextDay = WEEKDAYS[(WEEKDAYS.indexOf(day) + 1) % 7];
const Name = (d: string) => d[0].toUpperCase() + d.slice(1);

// Weekly on today's weekday, the middle one a day late.
const SHOTS: ShotEntry[] = [
  { id: "a", date: ago(21) },
  { id: "b", date: ago(13), notes: "kept" },
  { id: "c", date: ago(7) },
];
const seed = (shots: ShotEntry[], profile: Record<string, unknown> = {}) => {
  localStorage.setItem(STORAGE_KEYS.shots, JSON.stringify(shots));
  localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
};
const WEEKLY = { scheduleMode: "grid", shotDays: [day], intervalDays: 7 };
const stored = () =>
  JSON.parse(localStorage.getItem(STORAGE_KEYS.shots)!) as ShotEntry[];
const plans = () => stored().map((s) => s.plannedFor);

const renderApp = () =>
  render(
    <StorageHealthProvider>
      <ShotsProvider>
        <ProfileProvider>
          <App />
        </ProfileProvider>
      </ShotsProvider>
    </StorageHealthProvider>,
  );
const goTo = (tab: "Home" | "Trends" | "Settings") =>
  fireEvent.click(
    within(screen.getByRole("navigation")).getByRole("button", { name: tab }),
  );
const box = () =>
  screen.queryByRole("checkbox", { name: /^Use this for my/ }) as
    | HTMLInputElement
    | null;
const pickDay = (d: string) =>
  fireEvent.click(screen.getByRole("button", { name: Name(d) }));

beforeEach(() => localStorage.clear());

describe("the setup card and Settings offer the schedule to earlier shots", () => {
  it.each(["Home", "Settings"] as const)("on %s, off until ticked", (where) => {
    seed(SHOTS);
    renderApp();
    if (where === "Settings") goTo("Settings");
    expect(box()).toBeNull(); // no schedule yet, so nothing to offer
    fireEvent.click(screen.getByRole("radio", { name: /On certain days/ }));
    expect(box()).toBeNull();
    pickDay(day);
    expect(box()).toHaveAccessibleName(/Use this for my 3 earlier shots too/);
    expect(box()).not.toBeChecked();
    expect(plans()).toEqual([undefined, undefined, undefined]);

    fireEvent.click(box()!);
    expect(plans()).toEqual([ago(21), ago(14), ago(7)]);
    expect(stored()[1].notes).toBe("kept");

    // Moving to another day moves them too.
    pickDay(nextDay);
    pickDay(day);
    expect(plans()).toEqual([ago(20), ago(13), ago(6)]);

    fireEvent.click(box()!);
    expect(stored()).toEqual(SHOTS); // no leftover, not even an empty field
  });

  it("never touches a planned day that was already there", () => {
    seed([{ ...SHOTS[0], plannedFor: ago(25) }, SHOTS[1]], WEEKLY);
    renderApp();
    goTo("Settings");
    expect(box()).toHaveAccessibleName(/Use this for my earlier shot too/);
    fireEvent.click(box()!);
    expect(plans()).toEqual([ago(25), ago(14)]);
    fireEvent.click(box()!);
    expect(plans()).toEqual([ago(25), undefined]);
  });

  it("offers nothing when every shot has its planned day", () => {
    seed([{ ...SHOTS[0], plannedFor: ago(21) }], WEEKLY);
    renderApp();
    goTo("Settings");
    expect(box()).toBeNull();
  });
});

describe("Trends without a schedule", () => {
  it("asks for one, and lands on the question", () => {
    seed(SHOTS);
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("button", { name: "Set your shot schedule" }));
    expect(screen.getByRole("heading", { name: "Your journey" })).toHaveFocus();
  });

  it("doesn't ask someone who chose not to track it, or who has no shots", () => {
    seed(SHOTS, { scheduleMode: "none" });
    const chose = renderApp();
    goTo("Trends");
    expect(screen.queryByRole("button", { name: "Set your shot schedule" })).toBeNull();
    chose.unmount();
    seed([]);
    renderApp();
    goTo("Trends");
    expect(screen.queryByRole("button", { name: "Set your shot schedule" })).toBeNull();
  });

  it("adds earlier shots to the timing chart, and moves focus to it", async () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    goTo("Trends");
    const add = screen.getByRole("button", { name: "Add my earlier shots" });
    add.focus();
    fireEvent.click(add);
    expect(plans()).toEqual([ago(21), ago(14), ago(7)]);
    expect(screen.getByText("2 of 3 shots were taken on the planned day.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add my earlier shots" })).toBeNull();
    await expectFocusSettled("after adding earlier shots");
    expect(document.activeElement).toHaveAttribute("role", "slider");
  });
});

describe("picking a shot day", () => {
  it("selects Weekly along with the first day, and leaves a later choice alone", () => {
    seed(SHOTS);
    renderApp();
    const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.profile)!);
    fireEvent.click(screen.getByRole("radio", { name: /On certain days/ }));
    pickDay(day);
    expect(saved()).toMatchObject({ shotDays: [day], intervalDays: 7 });
    fireEvent.click(screen.getByRole("button", { name: "Every 2 weeks" }));
    pickDay(nextDay);
    expect(saved().intervalDays).toBe(14);
  });
});
