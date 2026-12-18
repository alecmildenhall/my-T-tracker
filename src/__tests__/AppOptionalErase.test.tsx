// Erasing a field's answers in Settings must reach the log sheet's unsaved
// draft too: the draft carries the answer, and saving it afterwards would put
// back exactly what the user had just confirmed erasing.
import { describe, it, expect, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import { STORAGE_KEYS } from "../storageKeys";
import type { ShotEntry } from "../types/shot";

beforeEach(() => localStorage.clear());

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
const goTo = (tab: "Home" | "History" | "Settings") =>
  fireEvent.click(
    within(screen.getByRole("navigation")).getByRole("button", { name: tab }),
  );
const sheetGone = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), {
    timeout: 3000,
  });
const stored = (): ShotEntry[] =>
  JSON.parse(localStorage.getItem(STORAGE_KEYS.shots) ?? "[]");

describe("App — erasing answers reaches the unsaved draft", () => {
  it("does not bring an erased answer back from a parked draft", async () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([{ id: "a", date: "2026-06-01", bleeding: "heavy" }]),
    );
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ firstRunDone: true, bleedingOn: true, crampingOn: true }),
    );
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "+ Log a shot" }));
    const group = (n: RegExp) => screen.getByRole("group", { name: n });
    fireEvent.click(within(group(/^Bleeding/)).getByRole("radio", { name: "Light" }));
    fireEvent.click(within(group(/^Cramping/)).getByRole("radio", { name: "Mild" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await sheetGone();

    goTo("Settings");
    fireEvent.click(screen.getByRole("button", { name: /Erase bleeding answers/ }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Erase" }),
    );
    await sheetGone();

    goTo("Home");
    fireEvent.click(screen.getByRole("button", { name: "+ Log a shot" }));
    // Only the erased field is cleared; the other answer in the draft stays.
    expect(
      within(group(/^Bleeding/)).getByRole("radio", { name: "Light" }),
    ).not.toBeChecked();
    expect(
      within(group(/^Cramping/)).getByRole("radio", { name: "Mild" }),
    ).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save shot" }));
    await waitFor(() => expect(stored()).toHaveLength(2));
    expect(stored().some((s) => "bleeding" in s)).toBe(false);
    expect(stored().find((s) => s.id !== "a")?.cramping).toBe("mild");
  });

  it("does not bring one back from a parked edit either", async () => {
    // The shot being edited has no bleeding answer of its own, so erasing
    // leaves it untouched and its parked edit would otherwise survive.
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: "2026-06-01", bleeding: "heavy" },
        { id: "b", date: "2026-06-08" },
      ]),
    );
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ firstRunDone: true, bleedingOn: true }),
    );
    renderApp();
    const editB = () => {
      goTo("History");
      fireEvent.click(screen.getByRole("tab", { name: "History" }));
      const row = screen
        .getAllByRole("listitem")
        .find((li) => /Jun 8/.test(li.textContent ?? ""))!;
      fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    };
    const bleeding = () => screen.getByRole("group", { name: /^Bleeding/ });

    editB();
    fireEvent.click(within(bleeding()).getByRole("radio", { name: "Light" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel editing" }));
    await sheetGone();

    goTo("Settings");
    fireEvent.click(screen.getByRole("button", { name: /Erase bleeding answers/ }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Erase" }),
    );
    await sheetGone();

    editB();
    expect(
      within(bleeding()).getByRole("radio", { name: "Light" }),
    ).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Update shot" }));
    await sheetGone();
    expect(stored().some((s) => "bleeding" in s)).toBe(false);
  });
});
