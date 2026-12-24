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

const held = vi.hoisted(() => ({
  isSafe: (): boolean => false,
  isUnused: (): boolean => false,
  keepScreen: () => {},
  cameBack: () => {},
  offered: vi.fn(),
}));
vi.mock("../hooks/useAppUpdates", () => ({
  useAppUpdates: (app: object) => {
    Object.assign(held, app);
    return held.offered;
  },
}));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  held.offered.mockClear();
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
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};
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

  // Opening the app and going straight to Settings used to keep the old version
  // for as long as you stayed there (Alec, 2026-12-24).
  it("may on Settings until something there is used, like a half-done name", () => {
    renderApp();
    goTo("Settings");
    expect(held.isSafe()).toBe(true);
    fireEvent.keyDown(screen.getByLabelText(/name/i), { key: "L" });
    expect(held.isSafe()).toBe(false);
    // Tapping the tab you are already on doesn't undo that.
    goTo("Settings");
    expect(held.isSafe()).toBe(false);
    goTo("Home");
    expect(held.isSafe()).toBe(true);
  });

  // Which earlier shots were ticked is kept in memory, to move them when the
  // schedule is corrected on another screen.
  it("may not in use while earlier shots are ticked to follow the schedule", async () => {
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ scheduleMode: "grid", intervalDays: 7, shotDays: ["wednesday"] }),
    );
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("checkbox", { name: /earlier shot/i }));
    goTo("Home");
    expect(held.isUnused()).toBe(false);
    // But the box stays ticked, so it must not stop updates for good.
    expect(held.isSafe()).toBe(true);
    held.cameBack();
    await waitFor(() => expect(held.isUnused()).toBe(true));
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

describe("when the app may reload while you are using it", () => {
  it("may until something on the screen is pressed or typed in", () => {
    renderApp();
    expect(held.isUnused()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /log a shot/i }));
    expect(held.isUnused()).toBe(false);
  });

  it("may not while a finger is down, or text is selected", () => {
    renderApp();
    const title = screen.getByRole("heading", { level: 1 });
    fireEvent.pointerDown(title);
    expect(held.isUnused()).toBe(false);
    fireEvent.pointerUp(title);
    expect(held.isUnused()).toBe(true);
    // How a browser says that the finger is scrolling instead.
    fireEvent.pointerDown(title);
    fireEvent.pointerCancel(title);
    expect(held.isUnused()).toBe(true);
    window.getSelection()!.selectAllChildren(title);
    expect(held.isUnused()).toBe(false);
    window.getSelection()!.removeAllRanges();
  });

  it("is offered the moment only once Done on the setup card is saved", async () => {
    localStorage.clear();
    renderApp();
    fireEvent.click(screen.getByRole("radio", { name: /rather not track/i }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    held.offered.mockClear();
    let saved: string | null = null;
    held.offered.mockImplementation(() => {
      saved = localStorage.getItem(STORAGE_KEYS.profile);
    });
    goTo("Trends");
    await waitFor(() => expect(held.offered).toHaveBeenCalled());
    held.offered.mockReset();
    expect(saved).toContain('"firstRunDone":true');
  });

  it("is not offered a change of tab just because the app opened", async () => {
    renderApp();
    await new Promise((r) => setTimeout(r, 500));
    expect(held.offered).not.toHaveBeenCalled();
  });

  it("may again on the next tab, and offers the moment to an update", async () => {
    renderApp();
    fireEvent.click(screen.getByRole("heading", { level: 1 }));
    expect(held.isUnused()).toBe(false);
    held.offered.mockClear();
    goTo("Trends");
    // Not in the same moment: the screen just left may still be saving.
    expect(held.isUnused()).toBe(false);
    await waitFor(() => expect(held.offered).toHaveBeenCalledTimes(1));
    expect(held.isUnused()).toBe(true);
  });

  // A search is never written anywhere, so a reload could not bring it back.
  it("may not while the History list is searched", async () => {
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "first" } });
    goTo("Home");
    expect(held.isUnused()).toBe(false);
    // Losing it after a long absence is fine.
    held.cameBack();
    await waitFor(() => expect(held.isUnused()).toBe(true));
  });

  it("is not offered the moment until what Settings saves on leaving is saved", async () => {
    renderApp();
    goTo("Settings");
    const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    try {
      // No blur: tapping a tab on an iPhone doesn't take focus from the field.
      fireEvent.change(screen.getByLabelText(/start date/i), {
        target: { value: "2025-01-07" },
      });
      held.offered.mockClear();
      let safeThen: boolean | null = null;
      held.offered.mockImplementation(() => {
        safeThen = held.isSafe();
      });
      goTo("Trends");
      await waitFor(() => expect(held.offered).toHaveBeenCalled());
      expect(safeThen).toBe(false);
    } finally {
      held.offered.mockReset();
      refuse.mockRestore();
    }
  });

  // A week-old tab must not keep the old version because of what was pressed
  // before leaving it.
  it("may after a long absence, whatever was pressed before", async () => {
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(held.isUnused()).toBe(false);
    held.cameBack();
    await waitFor(() => expect(held.isUnused()).toBe(true));
    // Until it is used again.
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(held.isUnused()).toBe(false);
  });

  it("still keeps a half-done name on Settings after a long absence", () => {
    renderApp();
    goTo("Settings");
    fireEvent.keyDown(screen.getByLabelText(/name/i), { key: "L" });
    held.cameBack();
    expect(held.isSafe()).toBe(false);
  });

  // Dragging picks a shot without ever clicking.
  it("may not once a chart is being dragged, though scrolling is fine", async () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: daysAgo(14), doseMg: 40 },
        { id: "b", date: daysAgo(7), doseMg: 50 },
      ]),
    );
    renderApp();
    goTo("Trends");
    await waitFor(() => expect(held.isUnused()).toBe(true));
    const press = (el: Element) => {
      fireEvent.pointerDown(el);
      fireEvent.pointerUp(el);
    };
    press(document.querySelector(".app-main")!);
    expect(held.isUnused()).toBe(true);
    press(screen.getAllByRole("slider")[0]);
    expect(held.isUnused()).toBe(false);
  });

  it("may not when a link leads to one part of Settings", () => {
    localStorage.clear();
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /restore it in settings/i }));
    expect(held.isUnused()).toBe(false);
  });
});

describe("the screen after the app reloads itself", () => {
  const scrolledTo = () => vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const shown = () =>
    within(screen.getByRole("navigation"))
      .getAllByRole("button")
      .find((b) => b.getAttribute("aria-current"))?.textContent;

  it("is the same tab, scrolled to the same place", () => {
    const first = renderApp();
    goTo("Settings");
    vi.stubGlobal("scrollY", 420);
    held.keepScreen();
    vi.unstubAllGlobals();
    first.unmount();
    const scroll = scrolledTo();
    renderApp();
    expect(shown()).toBe("Settings");
    expect(scroll).toHaveBeenCalledWith({ top: 420 });
    scroll.mockRestore();
  });

  it("is the same History list or chart range", () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: daysAgo(500) },
        { id: "b", date: daysAgo(7) },
      ]),
    );
    const first = renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("button", { name: "1 year" }));
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    held.keepScreen();
    first.unmount();
    renderApp();
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Trends" }));
    expect(screen.getByRole("button", { name: "1 year" })).toHaveAttribute("aria-pressed", "true");
  });

  it("puts a keyboard user back on the tab they pressed", () => {
    const first = renderApp();
    goTo("Settings");
    const tab = () => screen.getByRole("button", { name: "Settings" });
    tab().focus();
    vi.spyOn(tab(), "matches").mockReturnValue(true); // jsdom: no focus ring
    held.keepScreen();
    first.unmount();
    renderApp();
    expect(tab()).toHaveFocus();
  });

  it("moves no focus for someone tapping, who would see a stray ring", () => {
    const first = renderApp();
    goTo("Settings");
    held.keepScreen();
    first.unmount();
    renderApp();
    expect(document.body).toHaveFocus();
  });

  it("is Home the next time the app opens", () => {
    const first = renderApp();
    goTo("Settings");
    held.keepScreen();
    first.unmount();
    renderApp().unmount();
    renderApp();
    expect(shown()).toBe("Home");
  });

  it("is Home once too much time has passed", () => {
    const first = renderApp();
    goTo("Settings");
    held.keepScreen();
    first.unmount();
    const later = Date.now() + 30_000;
    const now = vi.spyOn(Date, "now").mockReturnValue(later);
    renderApp();
    now.mockRestore();
    expect(shown()).toBe("Home");
  });

  it.each(["not json", '{"view":"history","segment":"x","at":' + Date.now() + "}", '{"view":"elsewhere","at":' + Date.now() + "}", "7"])(
    "is Home when what was kept makes no sense: %s",
    (kept) => {
      sessionStorage.setItem("hrt-shot-tracker:screen", kept);
      renderApp();
      expect(shown()).toBe("Home");
    },
  );
});
