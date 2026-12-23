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

  const pick = ({ hash, pathname, search, href }: Location) => ({
    hash,
    pathname,
    search,
    href,
  });

  const onMac = () =>
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
    );
  const onAndroid = () =>
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
    );
  const inIPhoneApp = () => {
    onIPhone();
    fromHomeScreen();
  };

  const inAndroidApp = () => {
    onAndroid();
    fromHomeScreen();
  };

  // Safari and the installed app keep separate shots. A backup made in Safari
  // would hold Safari's, and the app's would be deleted with it.
  const FROM_THE_BROWSER = [
    "Open the app from the home screen. In Settings, export a JSON backup.",
    "Come back to this page, pick your icon here and add the app to the home screen again.",
    "Open the new app. In Settings, import your backup.",
    "Once you see your shots in the new app, delete the old one from the home screen. This also deletes every shot saved in it, which is why you moved them first.",
  ];
  // The new copy starts empty, and deleting the old one deletes its shots and
  // these steps, so that comes last.
  const FROM_THE_APP = [
    "Export a JSON backup.",
    "Open this app’s page in Safari, pick your icon in Settings there and add the app to the home screen again. The address is localhost:3000.",
    "Open the new app. In Settings, import your backup.",
    "Once you see your shots in the new app, delete the old one from the home screen. This also deletes every shot saved in it, which is why you moved them first.",
  ];
  // Chrome updates an installed app's icon by itself, and won't add the same
  // app twice.
  const BY_ITSELF = [
    "Pick your icon here, then give it a day or two to change on the home screen.",
    "If it doesn’t change, export a JSON backup.",
    "Open your browser, go to localhost:3000 and keep that page open.",
    "Delete the app from the home screen. This can also delete your shots, which is why you made a backup in step 2.",
    "On the page in your browser, pick your icon in Settings and add the app to the home screen again.",
    "If your shots are missing, import your backup.",
  ];

  // Already on the page the others are sent to.
  const IN_CHROME = [
    ...BY_ITSELF.slice(0, 2),
    BY_ITSELF[3],
    "Come back to this page, pick your icon here and add the app to the home screen again.",
    BY_ITSELF[5],
  ];

  it.each([
    ["in the iPhone app", inIPhoneApp, FROM_THE_APP],
    ["in Safari on iPhone", onIPhone, FROM_THE_BROWSER],
    ["in Safari on a Mac", onMac, FROM_THE_BROWSER],
    ["in the Android app", inAndroidApp, BY_ITSELF],
    ["in Chrome on Android", onAndroid, IN_CHROME],
  ])("%s, shows the steps when asked, backup first", (_, device, expected) => {
    device();
    renderApp();
    goTo("Settings");
    expect(iconHint()).toBe(
      "Pick your icon before you add the app to the home screen. Already added it? See how to change it.",
    );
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
    ).toEqual(expected);

    fireEvent.click(link);
    expect(link).toHaveAttribute("aria-expanded", "false");
    expect(steps()).toBeNull();
  });

  const at = (origin: string) =>
    vi.stubGlobal("location", {
      ...pick(window.location),
      origin,
      host: new URL(origin).host,
    });
  const openSteps = () => {
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("button", { name: "See how to change it" }));
    return screen.getByRole("list", { name: "See how to change it" });
  };

  // An ordinary link to the app's own page opens inside the app. Safari takes
  // addresses that start with x-safari-.
  it("in the iPhone app, links to the app's page in Safari and shows its address", () => {
    inIPhoneApp();
    at("https://tracker.example");
    openSteps();
    const link = screen.getByRole("link", { name: "Open this app’s page in Safari" });
    expect(link).toHaveAttribute("href", "x-safari-https://tracker.example/");
    expect(link.closest("li")).toHaveTextContent("The address is tracker.example.");
  });

  // Android has no link that is sure to leave the app, and a page that opened
  // inside it would go when the app is deleted in the next step.
  it("in the Android app, gives the address without a link", () => {
    inAndroidApp();
    at("https://tracker.example");
    const steps = openSteps();
    expect(within(steps).queryByRole("link")).toBeNull();
    expect(steps).toHaveTextContent("go to tracker.example and keep that page open");
  });

  // The old app is still there at that step. Importing into it would show every
  // shot, just before the next step deletes it.
  it("in the iPhone app, the import link says to import in the new app", () => {
    inIPhoneApp();
    Element.prototype.scrollIntoView = vi.fn();
    openSteps();
    const heading = screen.getByRole("heading", { name: "Your data" });
    fireEvent.click(screen.getByRole("button", { name: "import your backup" }));
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription(
      "If you’re moving to a new copy of the app, it keeps its own shots separate. To import your backup there, open the new app and go to Settings.",
    );
    fireEvent.click(screen.getByRole("button", { name: "import" }));
    expect(screen.getByRole("button", { name: "Import backup (JSON)" })).toHaveFocus();
    // The export step is about this copy, so the note would only confuse.
    fireEvent.click(screen.getByRole("button", { name: "Export a JSON backup" }));
    expect(heading).not.toHaveAccessibleDescription();
  });

  const BROWSER_NOTE =
    /^You’re in the browser\. If you’ve added the app to the home screen, it keeps its own shots separate\. To export or import those, open the app and go to Settings there\.$/;

  it.each([
    ["in the iPhone app", inIPhoneApp, /^export a JSON backup$/i, false],
    ["in the iPhone app", inIPhoneApp, /^import your backup$/, false],
    ["on Android", onAndroid, /^export a JSON backup$/, false],
    ["on Android", onAndroid, /^import your backup$/, false],
    // The browser's buttons can't reach the app's shots, so using them here and
    // then deleting the app would lose everything.
    ["in Safari", onIPhone, /^export a JSON backup$/, true],
    ["in Safari", onIPhone, /^import your backup$/, true],
  ])("%s, a step's backup link takes you to the buttons (%#)", (_, device, label, warns) => {
    device();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("button", { name: "See how to change it" }));
    expect(screen.queryByText(BROWSER_NOTE)).toBeNull();
    const link = screen.getByRole("button", { name: label });
    link.focus();
    fireEvent.click(link);
    const heading = screen.getByRole("heading", { name: "Your data" });
    expect(heading).toHaveFocus();
    expectVisibleFocusRing("after jumping to Your data");
    // Focus alone can leave the heading at the very bottom of the screen.
    expect(scrolled.mock.contexts).toEqual([heading]);
    expect(scrolled).toHaveBeenCalledWith({ block: "start" });
    if (warns) expect(heading).toHaveAccessibleDescription(BROWSER_NOTE);
    else expect(screen.queryByText(BROWSER_NOTE)).toBeNull();
  });

  it.each([
    ["export", "Export backup (JSON)"],
    ["import", "Import backup (JSON)"],
  ])("in the browser note, \"%s\" points out that button without pressing it", (word, button) => {
    onIPhone();
    Element.prototype.scrollIntoView = vi.fn();
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("button", { name: "See how to change it" }));
    fireEvent.click(screen.getByRole("button", { name: "import your backup" }));
    const pressed = vi.fn();
    const target = screen.getByRole("button", { name: button });
    target.addEventListener("click", pressed);

    fireEvent.click(screen.getByRole("button", { name: word }));
    expect(target).toHaveFocus();
    // A tap shows no focus ring by itself, so the button is marked too.
    expect(target).toHaveClass("secondary-button--pointed");
    expect(pressed).not.toHaveBeenCalled();

    fireEvent.blur(target);
    expect(target).not.toHaveClass("secondary-button--pointed");
  });

  // Safari leaves focus where it was when a button is tapped, so the first
  // button is still focused when the second word is tapped.
  it.each([
    ["export", "import", "Import backup (JSON)"],
    ["import", "export", "Export backup (JSON)"],
  ])("points out the next button when \"%s\" is followed by \"%s\"", (first, second, button) => {
    onIPhone();
    Element.prototype.scrollIntoView = vi.fn();
    renderApp();
    goTo("Settings");
    fireEvent.click(screen.getByRole("button", { name: "See how to change it" }));
    fireEvent.click(screen.getByRole("button", { name: "import your backup" }));

    fireEvent.click(screen.getByRole("button", { name: first }));
    fireEvent.click(screen.getByRole("button", { name: second }));
    expect(screen.getByRole("button", { name: button })).toHaveFocus();
    expect(
      [...document.querySelectorAll(".secondary-button--pointed")],
    ).toEqual([screen.getByRole("button", { name: button })]);
  });

  it("opens a new copy with the icon it was added with, until another is picked", () => {
    // Its storage starts empty, and the choice is not in a backup.
    history.replaceState(null, "", "#notebook");
    try {
      const { unmount } = renderApp();
      expect(document.title).toBe("Notebook");
      goTo("Settings");
      expect(within(icons()).getByRole("radio", { name: "Notebook" })).toBeChecked();
      fireEvent.click(within(icons()).getByRole("radio", { name: "Shot" }));
      expect(document.title).toBe("T-Shot Tracker");
      unmount();
      renderApp();
      expect(document.title).toBe("T-Shot Tracker");
    } finally {
      history.replaceState(null, "", location.pathname);
    }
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
