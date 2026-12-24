// The bar that offers a new version. Nothing reloads the app by itself: only
// its button does, and never silently over something that isn't saved.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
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
import { expectFocusSettled } from "../test/focus";
import type { UseAppUpdates } from "../hooks/useAppUpdates";

const held = vi.hoisted(() => ({
  ready: true,
  updating: false,
  update: (() => {}) as unknown as ReturnType<typeof import("vitest").vi.fn>,
  options: null as null | Parameters<UseAppUpdates>[0],
}));
vi.mock("../hooks/useAppUpdates", () => ({
  useAppUpdates: (options: Parameters<UseAppUpdates>[0]) => {
    held.options = options;
    return held;
  },
}));

const scrollTo = (y: number) => {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  fireEvent.scroll(window);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  scrollTo(0);
  Object.assign(held, { ready: true, updating: false, update: vi.fn() });
  localStorage.setItem(
    STORAGE_KEYS.shots,
    JSON.stringify([
      { id: "a", date: "2026-01-07", notes: "first" },
      { id: "b", date: "2026-01-14", notes: "second" },
    ]),
  );
});

const app = () => (
  <StorageHealthProvider>
    <ShotsProvider>
      <ProfileProvider>
        <App />
      </ProfileProvider>
    </ShotsProvider>
  </StorageHealthProvider>
);
const goTo = (tab: string) =>
  fireEvent.click(
    within(screen.getByRole("navigation")).getByRole("button", { name: tab }),
  );
const button = () => screen.queryByRole("button", { name: "Update now" });
const press = () => fireEvent.click(button()!);
const closeSheet = async () => {
  fireEvent.click(
    screen.getByRole("button", { name: /^(close|cancel editing)$/i }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // Focus comes back a moment after the sheet goes, and would otherwise take
  // it from whatever the test focuses next.
  await expectFocusSettled("after closing the log sheet");
};
const startShot = async () => {
  fireEvent.click(screen.getByRole("button", { name: /log a shot/i }));
  fireEvent.change(screen.getByLabelText(/^notes/i), {
    target: { value: "half written" },
  });
  await closeSheet();
};
const startEdit = async (nth: number) => {
  fireEvent.click(screen.getAllByRole("button", { name: /^edit/i })[nth]);
  fireEvent.change(screen.getByLabelText(/^notes/i), {
    target: { value: `changed ${nth}` },
  });
  await closeSheet();
};
const answer = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name }),
  );

describe("the bar that offers an update", () => {
  it("is not there until an update is ready", () => {
    held.ready = false;
    const { rerender } = render(app());
    expect(button()).toBeNull();
    expect(screen.queryByText("An update is ready")).toBeNull();
    held.ready = true;
    rerender(app());
    act(() => goTo("Trends")); // App renders again
    expect(button()).not.toBeNull();
  });

  it("is on every tab, and is announced without taking focus", () => {
    render(app());
    for (const tab of ["Home", "Trends", "Settings"]) {
      goTo(tab);
      expect(button()).not.toBeNull();
      expect(screen.getByText("An update is ready")).toHaveAttribute(
        "role",
        "status",
      );
    }
    expect(document.activeElement).toBe(document.body);
  });

  // Room is made above the page, so further down it would move what is being
  // read, or about to be tapped, for a bar that is out of sight anyway.
  it("waits for the top of the page before making room", () => {
    scrollTo(400);
    render(app());
    expect(button()).toBeNull();
    scrollTo(0);
    expect(button()).not.toBeNull();
    scrollTo(400);
    expect(button()).not.toBeNull();
  });

  it("updates straight away when nothing would be lost", () => {
    render(app());
    press();
    expect(held.update).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says it is working, and keeps focus, while it updates", () => {
    held.updating = true;
    render(app());
    const working = screen.getByRole("button", { name: "Updating…" });
    working.focus();
    expect(document.activeElement).toBe(working);
    fireEvent.click(working);
    expect(held.update).not.toHaveBeenCalled();
  });

  // Tapping a button on an iPhone leaves the field focused, and some fields
  // save when you leave them.
  it("leaves the field you were in, so what you typed is saved", () => {
    render(app());
    const field = document.body.appendChild(document.createElement("input"));
    const left = vi.fn();
    field.addEventListener("blur", left);
    field.focus();
    press();
    expect(left).toHaveBeenCalledTimes(1);
    field.remove();
  });
});

describe("updating with something unsaved", () => {
  it("asks first about a shot you had started", async () => {
    render(app());
    await startShot();
    press();
    expect(held.update).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "You have an unsaved shot" }),
    ).toBeInTheDocument();
    // Marked like Delete: it loses something nobody asked to lose.
    expect(screen.getByRole("button", { name: "Update anyway" })).toHaveClass(
      "dialog-danger",
    );
    answer("Update anyway");
    expect(held.update).toHaveBeenCalledTimes(1);
  });

  it("opens that shot again to finish it", async () => {
    render(app());
    await startShot();
    press();
    answer("Finish the shot");
    expect(await screen.findByLabelText(/^notes/i)).toHaveValue("half written");
    expect(held.update).not.toHaveBeenCalled();
    await closeSheet();
    await expectFocusSettled("after going back to finish the shot");
  });

  it("asks about an edit, and opens that one", async () => {
    render(app());
    await startEdit(1);
    press();
    expect(
      screen.getByRole("dialog", { name: "You have an unsaved edit" }),
    ).toBeInTheDocument();
    answer("Finish the edit");
    expect(await screen.findByLabelText(/^notes/i)).toHaveValue("changed 1");
  });

  it("says so when there is more than one", async () => {
    render(app());
    await startShot();
    await startEdit(0);
    press();
    expect(
      screen.getByRole("dialog", { name: "You have 2 unsaved shots" }),
    ).toBeInTheDocument();
    answer("Finish the first one");
    expect(await screen.findByLabelText(/^notes/i)).toHaveValue("half written");
  });

  it("forgets an empty form", async () => {
    render(app());
    fireEvent.click(screen.getByRole("button", { name: /log a shot/i }));
    await closeSheet();
    press();
    expect(held.update).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape without updating, back on the button", async () => {
    render(app());
    await startShot();
    button()!.focus();
    press();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button()));
    expect(held.update).not.toHaveBeenCalled();
  });

  it("warns when the device isn't saving, and leads to the backup", () => {
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    try {
      render(app());
      goTo("Settings");
      fireEvent.change(screen.getByLabelText(/name/i), {
        target: { value: "Lou" },
      });
      goTo("Home");
      press();
      expect(held.update).not.toHaveBeenCalled();
      expect(
        screen.getByRole("dialog", { name: "Some changes aren’t saved" }),
      ).toBeInTheDocument();
      answer("Export a backup first");
      expect(
        screen.getByRole("button", { name: /export backup/i }),
      ).toBeInTheDocument();
    } finally {
      refuse.mockRestore();
    }
  });

  // A backup never has a shot still in the form, so offering one alone would
  // send someone to lose it.
  it("leads back to the shot, not the backup, when there are both", async () => {
    render(app());
    await startShot();
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    try {
      goTo("Settings");
      fireEvent.change(screen.getByLabelText(/name/i), {
        target: { value: "Lou" },
      });
      press();
      const dialog = screen.getByRole("dialog", {
        name: "You have an unsaved shot",
      });
      expect(dialog).toHaveTextContent(/isn’t saving changes/);
      expect(dialog).toHaveTextContent(/backup won’t include/);
      answer("Finish the shot");
      expect(await screen.findByLabelText(/^notes/i)).toHaveValue(
        "half written",
      );
    } finally {
      refuse.mockRestore();
    }
  });
});

describe("the moment of reloading", () => {
  const mayReload = () => {
    let may = false;
    act(() => {
      may = held.options!.mayReload();
    });
    return may;
  };

  it("asks about a shot started since pressing the button", async () => {
    render(app());
    press();
    await startShot();
    expect(mayReload()).toBe(false);
    expect(
      screen.getByRole("dialog", { name: "You have an unsaved shot" }),
    ).toBeInTheDocument();
  });

  it("goes ahead with what was agreed to, and only that", async () => {
    render(app());
    await startShot();
    press();
    answer("Update anyway");
    expect(mayReload()).toBe(true);
    await startEdit(0);
    expect(mayReload()).toBe(false);
  });

  it("asks again if the device stops saving after that", async () => {
    render(app());
    await startShot();
    press();
    answer("Update anyway");
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    try {
      goTo("Settings");
      fireEvent.change(screen.getByLabelText(/name/i), {
        target: { value: "Lou" },
      });
      expect(mayReload()).toBe(false);
      answer("Update anyway");
      expect(mayReload()).toBe(true);
    } finally {
      refuse.mockRestore();
    }
  });

  it("holds off while a field is being typed in", () => {
    render(app());
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    expect(mayReload()).toBe(false);
    field.remove();
    expect(mayReload()).toBe(true);
  });

  it("holds off if a sheet was opened in the meantime", () => {
    render(app());
    expect(held.options!.mayReload()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /log a shot/i }));
    expect(held.options!.mayReload()).toBe(false);
  });

  it("comes back to the same tab, and only that once", () => {
    const first = render(app());
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    held.options!.beforeReload();
    first.unmount();
    const second = render(app());
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    second.unmount();
    render(app());
    expect(
      screen.getByRole("button", { name: /log a shot/i }),
    ).toBeInTheDocument();
  });
});
