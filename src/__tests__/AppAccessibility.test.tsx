// What a screen reader or keyboard user gets from the whole app: which screen
// they are on, a way from the tabs into it, and word that an edit or a delete
// happened. What can only be seen in a real browser (focus hidden behind the
// tab bar, large text) is in scripts/smoke-pwa.mjs.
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
import type { ShotEntry } from "../types/shot";
import { STORAGE_KEYS } from "../storageKeys";
import { formatDateForDisplay, formatTimeForDisplay } from "../utils/datetime";
import { expectFocusSettled } from "../test/focus";
import { expectVisibleFocusRing } from "../test/focusRing";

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

const SHOTS: ShotEntry[] = [
  { id: "a", date: "2026-06-01" },
  { id: "b", date: "2026-06-08" },
];
const seed = (shots = SHOTS) =>
  localStorage.setItem(STORAGE_KEYS.shots, JSON.stringify(shots));

beforeEach(() => localStorage.clear());

describe("the page title", () => {
  it("names the screen you are on", () => {
    renderApp();
    expect(document.title).toBe("T-Shot Tracker");
    goTo("Trends");
    expect(document.title).toBe("Trends - T-Shot Tracker");
    goTo("Settings");
    expect(document.title).toBe("Settings - T-Shot Tracker");
    goTo("Home");
    expect(document.title).toBe("T-Shot Tracker");
  });

  it("never gives away a discreet icon, on any screen", () => {
    localStorage.setItem(
      STORAGE_KEYS.display,
      JSON.stringify({ appIcon: "notebook" }),
    );
    renderApp();
    expect(document.title).toBe("Notebook");
    goTo("Trends");
    expect(document.title).toBe("Trends - Notebook");
    goTo("Settings");
    expect(document.title).toBe("Settings - Notebook");
  });

  it("follows an icon changed in Settings, and still names the screen", () => {
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("radio", { name: "Chart" }));
    expect(document.title).toBe("Settings - Tracker");
  });
});

describe("skip to content", () => {
  it("comes straight after the tabs, so one press of Tab reaches it", () => {
    renderApp();
    const link = screen.getByRole("link", { name: "Skip to content" });
    const focusable = [...document.querySelectorAll("a[href], button")];
    expect(focusable[focusable.indexOf(link) - 1]).toHaveTextContent("Settings");
  });

  it.each([
    ["Home", ".greeting"],
    ["Trends", ".segments__tab[aria-selected='true']"],
    ["Settings", ".app-title"],
  ] as const)("on %s, moves focus to the top of the screen", (tab, target) => {
    renderApp();
    goTo(tab);
    const link = screen.getByRole("link", { name: "Skip to content" });
    link.focus();
    const address = window.location.href;
    fireEvent.click(link);
    expect(document.activeElement).toBe(document.querySelector(target));
    expectVisibleFocusRing(`after skipping to ${tab}'s content`);
    // A fragment left in the address sends later dialogs' focus to it.
    expect(window.location.href).toBe(address);
  });
});

describe("saying that a change happened", () => {
  const region = () =>
    document.querySelector("body > .visually-hidden[role='status']")!;
  const row = (date: string) =>
    screen
      .getByText(formatDateForDisplay(date), { selector: ".shot-list-item__date" })
      .closest("li")!;
  const sheetGone = () =>
    waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 3000,
    });
  const editFirst = async () => {
    fireEvent.click(within(row("2026-06-08")).getByRole("button", { name: /^Edit/ }));
    const before = region().firstElementChild;
    fireEvent.click(screen.getByRole("button", { name: "Update shot" }));
    // Not while the sheet covers it: nobody would hear the change.
    expect(region().firstElementChild).toBe(before);
    await sheetGone();
  };
  const remove = (date: string) => {
    fireEvent.click(within(row(date)).getByRole("button", { name: /^Delete/ }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
  };

  it("says an edit was saved, once the sheet is gone", async () => {
    seed();
    renderApp();
    const greeting = document.querySelector(".greeting")!.textContent;
    await editFirst();
    expect(region().textContent).toBe("Changes saved.");
    // Spoken only: the greeting is for logging a shot.
    expect(document.querySelector(".greeting")!.textContent).toBe(greeting);
  });

  it("says a second edit of the same shot too", async () => {
    // A live region speaks when it changes, so the same words need a new node.
    seed();
    renderApp();
    await editFirst();
    const first = region().firstElementChild;
    await editFirst();
    expect(region().textContent).toBe("Changes saved.");
    expect(region().firstElementChild).not.toBe(first);
  });

  it("says a shot was deleted, each time, and focus still lands somewhere", async () => {
    seed();
    renderApp();
    remove("2026-06-08");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(region().textContent).toBe("Shot deleted.");
    const first = region().firstElementChild;
    await expectFocusSettled("after deleting a shot");
    remove("2026-06-01");
    expect(region().textContent).toBe("Shot deleted.");
    expect(region().firstElementChild).not.toBe(first);
  });

  it("says a shot was deleted from History", () => {
    seed();
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    remove("2026-06-01");
    expect(region().textContent).toBe("Shot deleted.");
  });

  it("says nothing of a delete that was cancelled or refused", () => {
    seed();
    renderApp();
    fireEvent.click(within(row("2026-06-08")).getByRole("button", { name: /^Delete/ }));
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(region().textContent).toBe("");

    const real = Storage.prototype.setItem;
    const warn = console.warn;
    console.warn = () => {};
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    try {
      remove("2026-06-08");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(region().textContent).toBe("");
    } finally {
      Storage.prototype.setItem = real;
      console.warn = warn;
    }
  });

  it("is silent again once you move on", async () => {
    seed();
    renderApp();
    remove("2026-06-08");
    goTo("Trends");
    expect(region().textContent).toBe("");
  });
});

describe("a shot's buttons say which shot", () => {
  it("names the date, and the time when there is one, on Home and in History", () => {
    seed([
      { id: "a", date: "2026-06-08", time: "09:00" },
      { id: "b", date: "2026-06-08", time: "21:00" },
      { id: "c", date: "2026-06-01" },
    ]);
    renderApp();
    const names = [
      `shot from ${formatDateForDisplay("2026-06-08")}, ${formatTimeForDisplay("21:00")}`,
      `shot from ${formatDateForDisplay("2026-06-08")}, ${formatTimeForDisplay("09:00")}`,
      `shot from ${formatDateForDisplay("2026-06-01")}`,
    ];
    const check = () => {
      for (const n of names) {
        // Starts with the word on the button, so "click Edit" works by voice.
        expect(screen.getByRole("button", { name: `Edit ${n}` })).toHaveTextContent(/^Edit$/);
        expect(screen.getByRole("button", { name: `Delete ${n}` })).toHaveTextContent(/^Delete$/);
      }
    };
    check();
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    check();
  });

  it("names the saved value a Rename button is for", () => {
    seed([
      { id: "a", date: "2026-06-08", injectionSite: "stomach" },
      { id: "b", date: "2026-06-01", injectionSite: "thigh" },
    ]);
    renderApp();
    goTo("Settings");
    for (const v of ["stomach", "thigh"])
      expect(screen.getByRole("button", { name: `Rename ${v}` })).toHaveTextContent(/^Rename$/);
  });
});
