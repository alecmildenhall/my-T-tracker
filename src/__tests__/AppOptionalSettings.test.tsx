// Settings → the opt-in Bleeding and Cramping section, as the whole app shows
// it. Decided with Alec (2026-12-19): a heading and the two switches, each with
// its fixed line, and nothing else. No paragraph under the heading, no note
// when a switch flips, and no way to erase answers from here.
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import { STORAGE_KEYS } from "../storageKeys";

beforeEach(() => localStorage.clear());

const renderSettings = () => {
  render(
    <StorageHealthProvider>
      <ShotsProvider>
        <ProfileProvider>
          <App />
        </ProfileProvider>
      </ShotsProvider>
    </StorageHealthProvider>,
  );
  fireEvent.click(
    within(screen.getByRole("navigation")).getByRole("button", {
      name: "Settings",
    }),
  );
};

const section = () =>
  screen
    .getByRole("heading", { name: "Optional bleeding and cramping tracking" })
    .closest(".settings-section") as HTMLElement;

describe("Settings: optional bleeding and cramping tracking", () => {
  it("is a heading and two switches, with no paragraph under the heading", () => {
    renderSettings();
    const s = section();
    expect(s).not.toBeNull();
    expect(screen.queryByText("Optional logging fields")).toBeNull();
    expect(s.querySelector(".settings-section__desc")).toBeNull();
    expect(within(s).getAllByRole("switch")).toHaveLength(2);
    // Only the names and their fixed lines: nothing else is said.
    expect(s.textContent).toBe(
      "Optional bleeding and cramping tracking" +
        "BleedingTrack spotting or menstrual bleeding with your shots" +
        "CrampingTrack pelvic cramping with your shots",
    );
  });

  it("offers no Erase, even when answers are stored", () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: "2026-06-01", bleeding: "heavy", cramping: "mild" },
      ]),
    );
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ firstRunDone: true, bleedingOn: true, crampingOn: true }),
    );
    renderSettings();
    expect(screen.queryByRole("button", { name: /Erase/ })).toBeNull();
    expect(within(section()).queryByRole("button")).toBeNull();
  });

  it("says nothing when a switch flips, either way, and off keeps the answers", () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([{ id: "a", date: "2026-06-01", bleeding: "heavy" }]),
    );
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ firstRunDone: true, bleedingOn: true }),
    );
    renderSettings();
    const before = section().textContent;
    const bleeding = within(section()).getByRole("switch", { name: "Bleeding" });
    fireEvent.click(bleeding);
    expect(bleeding).toHaveAttribute("aria-checked", "false");
    expect(section().textContent).toBe(before);
    expect(within(section()).queryByRole("status")).toBeNull();
    fireEvent.click(bleeding);
    expect(bleeding).toHaveAttribute("aria-checked", "true");
    expect(section().textContent).toBe(before);
    const [shot] = JSON.parse(localStorage.getItem(STORAGE_KEYS.shots)!);
    expect(shot.bleeding).toBe("heavy");
  });
});
