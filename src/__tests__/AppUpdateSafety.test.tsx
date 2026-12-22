// The app reloads itself into a new version when you come back to it. These
// hold it to never doing so while that would throw something away: a shot you
// started and closed is kept in memory only, so a reload would lose it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import { STORAGE_KEYS } from "../storageKeys";

const held = vi.hoisted(() => ({ isSafe: (): boolean => false }));
vi.mock("../hooks/useAppUpdates", () => ({
  useAppUpdates: (isSafe: () => boolean) => {
    held.isSafe = isSafe;
  },
}));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(
    STORAGE_KEYS.shots,
    JSON.stringify([{ id: "a", date: "2026-01-07", notes: "first" }]),
  );
});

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
const goTo = (tab: string) =>
  fireEvent.click(
    within(screen.getByRole("navigation")).getByRole("button", { name: tab }),
  );
const closeSheet = async () => {
  fireEvent.click(screen.getByRole("button", { name: /^(close|cancel editing)$/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};

describe("when the app may reload into a new version", () => {
  it("may on Home and Trends with nothing open", () => {
    renderApp();
    expect(held.isSafe()).toBe(true);
    goTo("Trends");
    expect(held.isSafe()).toBe(true);
  });

  it("may not while the log sheet is open, and may after an empty one closes", async () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /log a shot/i }));
    expect(held.isSafe()).toBe(false);
    await closeSheet();
    expect(held.isSafe()).toBe(true);
  });

  it("may not after closing a shot you had started", async () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /log a shot/i }));
    fireEvent.change(screen.getByLabelText(/^notes/i), {
      target: { value: "half written" },
    });
    await closeSheet();
    expect(held.isSafe()).toBe(false);
  });

  it("may not after closing an edit you had started", async () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /^edit/i }));
    fireEvent.change(screen.getByLabelText(/^notes/i), {
      target: { value: "changed" },
    });
    await closeSheet();
    expect(held.isSafe()).toBe(false);
  });

  it("may not while asking whether to delete a shot", () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /^delete/i }));
    expect(held.isSafe()).toBe(false);
  });

  it("may not on Settings, where a name or a restore may be half done", () => {
    renderApp();
    goTo("Settings");
    expect(held.isSafe()).toBe(false);
    goTo("Home");
    expect(held.isSafe()).toBe(true);
  });

  it("may not while typing in a field", () => {
    renderApp();
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    expect(held.isSafe()).toBe(false);
    field.remove();
    expect(held.isSafe()).toBe(true);
  });

  it("may not while changes are not being saved", () => {
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    try {
      renderApp();
      goTo("Settings");
      fireEvent.change(screen.getByLabelText(/name/i), {
        target: { value: "Lou" },
      });
      goTo("Home");
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(held.isSafe()).toBe(false);
    } finally {
      refuse.mockRestore();
    }
  });
});
