// Someone logs shots first and sets a schedule later. Trends asks for the
// schedule, and their earlier shots can use it, only if they say so.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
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
import * as download from "../utils/download";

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

const savedProfile = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.profile)!);
/** The phone refuses to save shots, and only shots. */
const refuseShots = () => {
  const real = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k, v) {
    if (k === STORAGE_KEYS.shots) throw new DOMException("full", "QuotaExceededError");
    real.call(this, k, v);
  });
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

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

describe("earlier shots, once ticked", () => {
  const tick = (profile: Record<string, unknown> = WEEKLY, shots = SHOTS) => {
    seed(shots, profile);
    renderApp();
    goTo("Settings");
    fireEvent.click(box()!);
  };

  it("leaves a restored backup's planned days alone", async () => {
    vi.spyOn(download, "tryDownloadTextFile").mockReturnValue(true);
    tick();
    const backup = {
      app: "t-shot-tracker",
      formatVersion: 1,
      appVersion: "0.0.0",
      exportedAt: `${today}T12:00:00.000Z`,
      shots: SHOTS.map((s) => ({ ...s, plannedFor: ago(30) })),
      profile: { ...WEEKLY, shotDays: [nextDay] },
    };
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    // jsdom's File has no reliable text(), which is all the app reads.
    const file = { name: "b.json", text: async () => JSON.stringify(backup) } as unknown as File;
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await screen.findByText(/^Restored 3/);
    expect(savedProfile().shotDays).toEqual([nextDay]);
    expect(plans()).toEqual([ago(30), ago(30), ago(30)]);
    expect(box()).toBeNull();
  });

  // Safari doesn't blur a field when a button is tapped.
  it("follows a number typed just before leaving the screen", () => {
    tick(WEEKLY, [{ id: "a", date: ago(21) }, { id: "c", date: ago(0) }]);
    expect(plans()).toEqual([ago(21), ago(0)]);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "2" } });
    goTo("Home");
    expect(savedProfile().intervalDays).toBe(14);
    expect(plans()).toEqual([ago(14), ago(0)]);
  });

  it("measures the next shot on the same weeks, until unticked", () => {
    tick({ ...WEEKLY, intervalDays: 28 });
    expect(savedProfile().scheduleAnchor).toBe(ago(7));
    fireEvent.click(box()!);
    expect(savedProfile().scheduleAnchor).toBeUndefined();
  });

  it("stays ticked when the phone refuses to take the days off", () => {
    tick();
    refuseShots();
    fireEvent.click(box()!);
    expect(plans()).toEqual([ago(21), ago(14), ago(7)]);
    expect(box()).toBeChecked();
  });

  it("stays unticked when the phone refuses to add them", () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    goTo("Settings");
    refuseShots();
    fireEvent.click(box()!);
    expect(box()).not.toBeChecked();
    expect(savedProfile().scheduleAnchor).toBeUndefined();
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

describe("Trends, adding earlier shots", () => {
  it("measures the next shot on the same weeks", () => {
    seed(SHOTS, { ...WEEKLY, intervalDays: 28 });
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("button", { name: "Add my earlier shots" }));
    expect(savedProfile().scheduleAnchor).toBe(ago(7));
  });

  it("keeps the button, and focus on it, when the phone refuses", () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    goTo("Trends");
    refuseShots();
    const add = screen.getByRole("button", { name: "Add my earlier shots" });
    add.focus();
    fireEvent.click(add);
    expect(add).toBeInTheDocument();
    expect(add).toHaveFocus();
    expect(savedProfile().scheduleAnchor).toBeUndefined();
  });
});

describe("picking a shot day", () => {
  it("gives back an every-so-many-days number after a look at certain days", () => {
    seed(SHOTS, { scheduleMode: "rolling", intervalDays: 10 });
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("radio", { name: /On certain days/ }));
    pickDay(day);
    expect(savedProfile().intervalDays).toBe(7);
    fireEvent.click(screen.getByRole("radio", { name: /Every so many days/ }));
    expect(savedProfile()).toMatchObject({ scheduleMode: "rolling", intervalDays: 10 });
    expect(screen.getByRole("spinbutton")).toHaveValue(10);
  });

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

  it("selects Weekly again on coming back to days already picked", () => {
    seed(SHOTS, { scheduleMode: "rolling", intervalDays: 10 });
    renderApp();
    goTo("Settings");
    const pick = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
    pick(/On certain days/);
    pickDay(day);
    pick(/Every so many days/);
    pick(/On certain days/);
    expect(savedProfile()).toMatchObject({ scheduleMode: "grid", shotDays: [day], intervalDays: 7 });
    expect(screen.getByRole("spinbutton")).toHaveValue(1);
    pick(/Every so many days/);
    expect(savedProfile().intervalDays).toBe(10);
  });
});

describe("earlier shots added on one screen", () => {
  const onADifferentDay = () => {
    pickDay(nextDay);
    pickDay(day);
  };
  const moved = [ago(20), ago(13), ago(6)];

  it("move with a schedule corrected on another", () => {
    seed(SHOTS);
    renderApp();
    fireEvent.click(screen.getByRole("radio", { name: /On certain days/ }));
    pickDay(day);
    fireEvent.click(box()!);
    expect(plans()).toEqual([ago(21), ago(14), ago(7)]);
    goTo("Settings");
    expect(box()).toBeChecked();
    onADifferentDay();
    expect(plans()).toEqual(moved);
    fireEvent.click(box()!);
    expect(plans()).toEqual([undefined, undefined, undefined]);
  });

  it("aren't asked about once they'd rather not track, and come back with a schedule", () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    goTo("Settings");
    fireEvent.click(box()!);
    fireEvent.click(screen.getByRole("radio", { name: /rather not track/ }));
    expect(box()).toBeNull();
    expect(plans()).toEqual([undefined, undefined, undefined]);
    fireEvent.click(screen.getByRole("radio", { name: /On certain days/ }));
    expect(box()).toBeChecked();
    expect(plans()).toEqual([ago(21), ago(14), ago(7)]);
  });

  it("move with it when they were added in Trends, too", () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("button", { name: "Add my earlier shots" }));
    goTo("Settings");
    expect(box()).toBeChecked();
    onADifferentDay();
    expect(plans()).toEqual(moved);
  });

  it("are no longer offered once those shots are gone", async () => {
    seed(SHOTS.slice(0, 1), WEEKLY);
    renderApp();
    goTo("Settings");
    fireEvent.click(box()!);
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    goTo("Settings");
    expect(box()).toBeNull();
  });
});

describe("an unfinished edit, when its shot is given a planned day", () => {
  const openMiddle = async () => {
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Edit/ })[1]);
    return within(await screen.findByRole("dialog"));
  };
  const close = async () => {
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };

  it("is kept, with the new planned day in it", async () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    let sheet = await openMiddle();
    fireEvent.change(sheet.getByLabelText(/^Notes/), { target: { value: "half-typed" } });
    await close();
    goTo("Settings");
    fireEvent.click(box()!);
    sheet = await openMiddle();
    expect(sheet.getByLabelText(/^Notes/)).toHaveValue("half-typed");
    fireEvent.click(sheet.getByRole("button", { name: /^(Save|Update)/ }));
    expect(stored()[1]).toMatchObject({ notes: "half-typed", plannedFor: ago(14) });
  });

  it("saved with another planned day, is no longer one of the ticked shots", async () => {
    seed([{ ...SHOTS[0], plannedFor: ago(21) }, SHOTS[1]], WEEKLY);
    renderApp();
    goTo("Settings");
    fireEvent.click(box()!);
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Edit/ })[0]);
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.change(sheet.getByLabelText(/^Planned for/), { target: { value: ago(12) } });
    fireEvent.click(sheet.getByRole("button", { name: /^(Save|Update)/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(plans()).toEqual([ago(21), ago(12)]);
    goTo("Settings");
    expect(box()).toBeNull();
  });

  it("is kept with a planned day typed by hand", async () => {
    seed(SHOTS, WEEKLY);
    renderApp();
    let sheet = await openMiddle();
    fireEvent.change(sheet.getByLabelText(/^Planned for/), { target: { value: ago(12) } });
    await close();
    goTo("Settings");
    fireEvent.click(box()!);
    sheet = await openMiddle();
    expect(sheet.getByLabelText(/^Planned for/)).toHaveValue(ago(12));
  });
});
