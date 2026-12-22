// Settings → Appearance, and the look it applies to the whole app.
// From the redesign prototype Alec approved (2026-12-20): Match my device,
// Light or Dark, then a choice of three app icons, placed after the bleeding
// and cramping section and before Saved values.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import { STORAGE_KEYS } from "../storageKeys";
import { APP_ICONS } from "../utils/appearance";
import { expectVisibleFocusRing } from "../test/focusRing";

// A controllable stand-in for the device's light/dark setting. jsdom has no
// matchMedia at all.
let deviceDark = false;
const listeners = new Set<(e: MediaQueryListEvent) => void>();
function setDeviceDark(dark: boolean) {
  deviceDark = dark;
  for (const l of listeners) l({ matches: dark } as MediaQueryListEvent);
}

beforeEach(() => {
  localStorage.clear();
  deviceDark = false;
  listeners.clear();
  delete document.documentElement.dataset.theme;
  document.head.innerHTML =
    '<meta name="theme-color" content="#000000">' +
    '<meta name="color-scheme" content="dark">' +
    '<link rel="icon" type="image/svg+xml" href="/icon.svg">';
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("dark") ? deviceDark : false;
    },
    media: query,
    addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) =>
      listeners.add(l),
    removeEventListener: (_: string, l: (e: MediaQueryListEvent) => void) =>
      listeners.delete(l),
  }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
const theme = () => document.documentElement.dataset.theme;
const appearance = () => screen.getByRole("radiogroup", { name: "Appearance" });
const icons = () => screen.getByRole("radiogroup", { name: "App icon" });

describe("Settings: Appearance", () => {
  it("sits after bleeding and cramping and before Saved values", () => {
    renderApp();
    goTo("Settings");
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    const at = headings.indexOf("Appearance");
    expect(at).toBeGreaterThan(-1);
    expect(headings[at - 1]).toBe("Optional bleeding and cramping tracking");
    expect(headings[at + 1]).toBe("Saved values");
  });

  it("offers Match my device, Light and Dark, starting on Match my device", () => {
    renderApp();
    goTo("Settings");
    const options = within(appearance()).getAllByRole("radio");
    expect(options.map((o) => o.getAttribute("aria-label") ?? o.closest("label")?.textContent)).toEqual([
      "Match my device",
      "Light",
      "Dark",
    ]);
    expect(within(appearance()).getByRole("radio", { name: "Match my device" })).toBeChecked();
    expect(
      screen.getByText("Match my device follows your phone’s light or dark setting."),
    ).toBeInTheDocument();
  });

  it("follows the device until someone picks, including when the device changes", () => {
    deviceDark = true;
    renderApp();
    expect(theme()).toBe("dark");
    act(() => setDeviceDark(false));
    expect(theme()).toBe("light");
    act(() => setDeviceDark(true));
    expect(theme()).toBe("dark");
  });

  it("applies Light or Dark at once, and stops following the device", () => {
    deviceDark = true;
    renderApp();
    goTo("Settings");
    fireEvent.click(within(appearance()).getByRole("radio", { name: "Light" }));
    expect(theme()).toBe("light");
    act(() => setDeviceDark(true));
    expect(theme()).toBe("light");

    fireEvent.click(within(appearance()).getByRole("radio", { name: "Dark" }));
    expect(theme()).toBe("dark");
    act(() => setDeviceDark(false));
    expect(theme()).toBe("dark");

    fireEvent.click(
      within(appearance()).getByRole("radio", { name: "Match my device" }),
    );
    expect(theme()).toBe("light");
  });

  it("remembers the choice on this device, outside the profile and the backup", () => {
    const { unmount } = renderApp();
    goTo("Settings");
    fireEvent.click(within(appearance()).getByRole("radio", { name: "Dark" }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.display) ?? "{}")).toEqual({
      appearance: "dark",
    });
    // A backup is your entries and profile. How this phone shows them is not
    // part of that, and an import must not change it.
    expect(localStorage.getItem(STORAGE_KEYS.profile) ?? "").not.toContain("dark");
    unmount();
    delete document.documentElement.dataset.theme;

    renderApp();
    expect(theme()).toBe("dark");
    goTo("Settings");
    expect(within(appearance()).getByRole("radio", { name: "Dark" })).toBeChecked();
  });
});

describe("Settings: App icon", () => {
  it("offers Shot, Notebook and Lines and dots, starting on Shot", () => {
    renderApp();
    goTo("Settings");
    const names = within(icons())
      .getAllByRole("radio")
      .map((r) => r.closest("label")?.textContent);
    expect(names).toEqual(["Shot", "Notebook", "Lines and dots"]);
    expect(within(icons()).getByRole("radio", { name: "Shot" })).toBeChecked();
    expect(screen.queryByText(/show what the app is for/)).toBeNull();
  });

  const onIPhone = () =>
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15",
    );

  /** What the hint under App icon says. Not toHaveAccessibleDescription: it
   *  adds a space after the link that is not on screen. */
  const iconHint = () =>
    document
      .getElementById(icons().getAttribute("aria-describedby")!)!
      .textContent!.replace(/\s+/g, " ")
      .trim();
  const fromHomeScreen = () =>
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

  it("in the iPhone app, says to back up before adding the app again", () => {
    // There the new copy starts empty, and deleting the old one deletes its
    // shots.
    onIPhone();
    fromHomeScreen();
    renderApp();
    goTo("Settings");
    expect(iconHint()).toBe(
      "Pick your icon before you add the app to your home screen. Already added it? To change it, export a JSON backup first, because deleting the app clears your shots. Then delete the app, pick your icon in Safari, add the app again and import your backup.",
    );
  });

  it("in Safari on iPhone, sends you to the app for the backup", () => {
    // Safari and the app keep separate shots. A backup made here would hold
    // Safari's, and the app's would be deleted with it.
    onIPhone();
    renderApp();
    goTo("Settings");
    expect(iconHint()).toBe(
      "Pick your icon before you add the app to your home screen. Already added it? See how to change it.",
    );
    expect(
      screen.queryByRole("button", { name: /export a JSON backup/i }),
    ).toBeNull();
  });

  it("in Safari on a Mac, never offers to back up the browser's own shots", () => {
    // An app added to the Dock keeps separate shots, as on iPhone.
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
    );
    renderApp();
    goTo("Settings");
    expect(iconHint()).toMatch(/See how to change it\.$/);
    expect(
      screen.queryByRole("button", { name: /export a JSON backup/i }),
    ).toBeNull();
  });

  it("in Safari on iPhone, shows the steps when asked, backup first", () => {
    onIPhone();
    renderApp();
    goTo("Settings");
    const link = screen.getByRole("button", { name: "See how to change it" });
    const steps = () => screen.queryByRole("list", { name: "See how to change it" });
    expect(link).toHaveAttribute("aria-expanded", "false");
    expect(steps()).toBeNull();

    fireEvent.click(link);
    expect(link).toHaveAttribute("aria-expanded", "true");
    expect(
      within(steps()!)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "Open the app from your home screen. In Settings, export a JSON backup.",
      "Delete the app from your home screen. This clears its shots.",
      "Come back to this page, pick your icon here and add the app again.",
      "Open the new app. In Settings, import your backup.",
    ]);

    fireEvent.click(link);
    expect(link).toHaveAttribute("aria-expanded", "false");
    expect(steps()).toBeNull();
  });

  const BROWSER_NOTE =
    /You’re in the browser, so these buttons use the shots saved here/;

  it.each([
    ["in the iPhone app", true, "export a JSON backup"],
    ["in the iPhone app", true, "import your backup"],
    ["on Android", false, "export a JSON backup"],
  ])("%s (iPhone: %s), \"%s\" takes you to the buttons", (_, iPhone, label) => {
    if (iPhone) {
      onIPhone();
      fromHomeScreen();
    }
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    renderApp();
    goTo("Settings");
    const link = screen.getByRole("button", { name: label });
    link.focus();
    fireEvent.click(link);
    const heading = screen.getByRole("heading", { name: "Your data" });
    expect(heading).toHaveFocus();
    expectVisibleFocusRing("after jumping to Your data");
    // Focus alone can leave the heading at the very bottom of the screen.
    expect(scrolled.mock.contexts).toEqual([heading]);
    expect(scrolled).toHaveBeenCalledWith({ block: "start" });
    // Here the buttons are the right ones.
    expect(screen.queryByText(BROWSER_NOTE)).toBeNull();
  });

  it.each(["export a JSON backup", "import your backup"])(
    "in Safari's steps, \"%s\" shows the buttons and says whose shots they use",
    (label) => {
      // The browser's buttons can't reach the app's shots, so using them here
      // and then deleting the app would lose everything.
      onIPhone();
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      renderApp();
      goTo("Settings");
      expect(screen.queryByText(BROWSER_NOTE)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "See how to change it" }));
      const link = screen.getByRole("button", { name: label });
      link.focus();
      fireEvent.click(link);
      const heading = screen.getByRole("heading", { name: "Your data" });
      expect(heading).toHaveFocus();
      expect(scrolled.mock.contexts).toEqual([heading]);
      expect(screen.getByText(BROWSER_NOTE)).toBeInTheDocument();
      expect(heading).toHaveAccessibleDescription(BROWSER_NOTE);
    },
  );

  it("everywhere else, says the icon can take a while", () => {
    // Chrome updates an installed app's icon by itself, and won't add the same
    // app twice.
    renderApp();
    goTo("Settings");
    expect(iconHint()).toBe(
      "Pick your icon before you add the app to your home screen. Already added it? The icon can take a day or two to change. If it doesn’t, export a JSON backup, then delete the app and add it again.",
    );
  });

  it("points the browser's icons at the chosen one, and remembers it", () => {
    const { unmount } = renderApp();
    const shot = APP_ICONS[0];
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe(
      shot.svg,
    );
    goTo("Settings");
    fireEvent.click(within(icons()).getByRole("radio", { name: "Lines and dots" }));
    const lines = APP_ICONS.find((i) => i.id === "lines")!;
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe(
      lines.svg,
    );
    expect(
      document.head.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"),
    ).toBe(lines.png);
    unmount();

    renderApp();
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe(
      lines.svg,
    );
  });

  it("keeps both choices when the other one changes", () => {
    renderApp();
    goTo("Settings");
    fireEvent.click(within(appearance()).getByRole("radio", { name: "Dark" }));
    fireEvent.click(within(icons()).getByRole("radio", { name: "Notebook" }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.display) ?? "{}")).toEqual({
      appearance: "dark",
      appIcon: "notebook",
    });
  });
});

describe("page titles in the redesign", () => {
  it("hides the app's name on Home, where the greeting is the title, but keeps it for screen readers", () => {
    renderApp();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("T-Shot Tracker");
    expect(h1).toHaveClass("visually-hidden");
  });

  it("draws a wavy underline under the Home greeting, hidden from screen readers", () => {
    renderApp();
    const greeting = document.querySelector(".greeting");
    const wrap = greeting?.closest(".title-wave");
    expect(wrap).not.toBeNull();
    const wave = wrap!.querySelector(".title-wave__line");
    expect(wave).not.toBeNull();
    expect(wave).toHaveAttribute("aria-hidden", "true");
  });

  it("shows Settings as a visible title with the same underline", () => {
    renderApp();
    goTo("Settings");
    const h1 = screen.getByRole("heading", { level: 1, name: "Settings" });
    expect(h1).not.toHaveClass("visually-hidden");
    expect(h1.closest(".title-wave")?.querySelector(".title-wave__line")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("pain on a row", () => {
  it("colors the pill by its level, so Moderate and Severe read apart", () => {
    localStorage.setItem(
      STORAGE_KEYS.shots,
      JSON.stringify([
        { id: "a", date: "2026-12-01", pain: "moderate" },
        { id: "b", date: "2026-12-08", pain: "severe" },
      ]),
    );
    renderApp();
    expect(screen.getByText("Pain: Moderate")).toHaveClass(
      "shot-list-item__pill--moderate",
    );
    expect(screen.getByText("Pain: Severe")).toHaveClass(
      "shot-list-item__pill--severe",
    );
  });
});
