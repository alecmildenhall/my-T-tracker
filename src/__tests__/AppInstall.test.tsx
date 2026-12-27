// The offer to add the app to the home screen, and the first-visit card, as
// the whole app shows them on each device. Decided with Alec (2026-12-23): one
// slim row on Home and in Settings, never a big card, first visit included.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import { STORAGE_KEYS } from "../storageKeys";
import { expectFocusSettled } from "../test/focus";
import * as download from "../utils/download";

const UA = {
  safari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iosChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  computer:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

const on = (device: keyof typeof UA) =>
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(UA[device]);

/** Opened from the home screen, by iPhone's own flag. */
const installed = () =>
  Object.defineProperty(navigator, "standalone", {
    value: true,
    configurable: true,
  });

const seedShots = (n: number) =>
  localStorage.setItem(
    STORAGE_KEYS.shots,
    JSON.stringify(
      Array.from({ length: n }, (_, i) => ({
        id: `s${i}`,
        date: `2026-0${i + 1}-06`,
      })),
    ),
  );
const seedProfile = (profile: Record<string, unknown>) =>
  localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));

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

const row = () =>
  screen.queryByRole("region", { name: /^Add this app to/ });
const intro = () =>
  screen.queryByRole("region", { name: "Keep track of your T shots" });
const setup = () =>
  screen.queryByRole("region", {
    name: /^(Before your first shot|Finish setting up|Set your shot schedule|Add your name|Add your T start date)$/,
  });
const logButton = () => screen.getByRole("button", { name: /Log a shot/ });
const isBefore = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const openSteps = () =>
  fireEvent.click(screen.getByRole("button", { name: "How to download" }));

const SAFARI_WARNING =
  "This is needed to remember your shots. Safari deletes them if you don’t use this website for 7 days.";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  delete (navigator as { standalone?: boolean }).standalone;
});

describe("Home: the row that offers the app", () => {
  it.each(["safari", "iosChrome", "android"] as const)(
    "is the same slim row under Log a shot, with and without shots (%s)",
    (device) => {
      on(device);
      const first = renderApp();
      expect(row()).toHaveAccessibleName("Add this app to the home screen");
      expect(isBefore(logButton(), row()!)).toBe(true);
      const words = row()!.textContent;
      first.unmount();

      seedShots(2);
      renderApp();
      expect(row()!.textContent).toBe(words);
      expect(isBefore(logButton(), row()!)).toBe(true);
    },
  );

  it("names the computer on a computer", () => {
    on("computer");
    renderApp();
    expect(row()).toHaveAccessibleName("Add this app to your computer");
  });

  it("warns that Safari deletes shots, in Safari on an iPhone only", () => {
    on("safari");
    const safari = renderApp();
    expect(row()).toHaveTextContent(SAFARI_WARNING);
    safari.unmount();
    for (const other of ["iosChrome", "android", "computer"] as const) {
      vi.restoreAllMocks();
      on(other);
      const view = renderApp();
      expect(row()).not.toHaveTextContent(/Safari/);
      view.unmount();
    }
  });

  it("is gone once the app is opened from the home screen", () => {
    on("safari");
    installed();
    renderApp();
    expect(row()).toBeNull();
    goTo("Settings");
    expect(row()).toBeNull();
  });

  it("shows the icon this person picked", () => {
    on("safari");
    localStorage.setItem(
      STORAGE_KEYS.display,
      JSON.stringify({ appIcon: "notebook" }),
    );
    renderApp();
    expect(row()!.querySelector("img")!.getAttribute("src")).toMatch(
      /notebook\.svg$/,
    );
  });
});

describe("Home: a first visit on a phone", () => {
  it("says what the app is above Log a shot, with an example chart", () => {
    on("safari");
    renderApp();
    expect(isBefore(intro()!, logButton())).toBe(true);
    expect(intro()).toHaveTextContent(
      "Totally private. No account, no shared data.",
    );
    // Labeled, so nobody takes it for their own data.
    expect(within(intro()!).getByText("Example")).toBeInTheDocument();
    expect(intro()).toHaveTextContent("Left stomach shots were the sorest.");
  });

  it("keeps the setup card for later: after a shot, or in the installed app", () => {
    on("safari");
    const first = renderApp();
    expect(setup()).toBeNull();
    first.unmount();

    seedShots(1);
    const logged = renderApp();
    expect(intro()).toBeNull();
    expect(isBefore(row()!, setup()!)).toBe(true);
    logged.unmount();

    localStorage.clear();
    installed();
    renderApp();
    expect(intro()).toBeNull();
    expect(isBefore(setup()!, logButton())).toBe(true);
  });

  it("goes straight to the setup card on a computer", () => {
    on("computer");
    renderApp();
    expect(intro()).toBeNull();
    expect(isBefore(setup()!, logButton())).toBe(true);
  });
});

describe("Home: the setup card asks only for what is missing", () => {
  const NAME = "What should the app call you?";
  const START = "When did you start T?";
  const RHYTHM = "When do you take your shots?";
  const answers = {
    schedule: { scheduleMode: "grid", shotDays: ["monday"], intervalDays: 7 },
    name: { preferredName: "Lou" },
    start: { startDate: "2025-01-02" },
  };
  it.each([
    [3, [], "Finish setting up", [RHYTHM, NAME, START]],
    [3, ["name", "start"], "Set your shot schedule", [RHYTHM]],
    [0, [], "Before your first shot", [RHYTHM, NAME, START]],
    [0, ["schedule"], "Finish setting up", [NAME, START]],
    [0, ["schedule", "start"], "Add your name", [NAME]],
    [0, ["schedule", "name"], "Add your T start date", [START]],
  ] as [number, (keyof typeof answers)[], string, string[]][])(
    "with %i shots and having %j, it is titled “%s”",
    (shots, have, title, asks) => {
      on("safari");
      installed();
      if (shots) seedShots(shots);
      seedProfile(Object.assign({}, ...have.map((k) => answers[k])));
      renderApp();
      expect(setup()).toHaveAccessibleName(title);
      for (const q of [RHYTHM, NAME, START])
        expect([q, within(setup()!).queryAllByText(q).length > 0]).toEqual([
          q,
          asks.includes(q),
        ]);
    },
  );

  // A name and a start date are optional: once they've logged a shot without
  // giving them, the card doesn't come back to ask (Alec, 2026-12-23).
  it.each([
    ["a schedule", answers.schedule],
    ["“I’d rather not track this”", { scheduleMode: "none" }],
  ])("with shots logged and %s, never asks for a name or start date", (_, have) => {
    on("safari");
    installed();
    seedShots(1);
    seedProfile(have);
    renderApp();
    expect(setup()).toBeNull();
  });

  it("goes with the first shot when only the name and start date were left out", async () => {
    on("safari");
    installed();
    renderApp();
    fireEvent.click(screen.getByRole("radio", { name: /I.d rather not track this/ }));
    expect(setup()).not.toBeNull();
    fireEvent.click(logButton());
    fireEvent.click(await screen.findByRole("button", { name: "Save shot" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectFocusSettled("after logging the first shot");
    expect(setup()).toBeNull();
  });

  it("asks for the rest again until the first shot, but never after Done", () => {
    on("safari");
    installed();
    renderApp();
    const back = () => {
      goTo("Trends");
      goTo("Home");
    };
    fireEvent.click(screen.getByRole("radio", { name: /I.d rather not track this/ }));
    back();
    expect(setup()).toHaveAccessibleName("Finish setting up");
    expect(within(setup()!).queryByText(RHYTHM)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    back();
    expect(setup()).toBeNull();
  });

  it("with shots logged, keeps the name and start date beside the schedule until they leave Home", () => {
    on("safari");
    installed();
    seedShots(3);
    renderApp();
    fireEvent.click(screen.getByRole("radio", { name: /I.d rather not track this/ }));
    expect(within(setup()!).getByText(NAME)).toBeInTheDocument();
    goTo("Trends");
    goTo("Home");
    expect(setup()).toBeNull();
  });

  // Otherwise deleting every shot, or half-changing the schedule in Settings,
  // brought it back.
  it("stays gone after that, even with every shot deleted", () => {
    on("safari");
    installed();
    seedShots(1);
    seedProfile({ scheduleMode: "none" });
    const first = renderApp();
    expect(setup()).toBeNull();
    first.unmount();
    seedShots(0);
    renderApp();
    expect(setup()).toBeNull();
  });

  it("still asks for the schedule after the first shot when it was left out", async () => {
    on("safari");
    installed();
    renderApp();
    fireEvent.click(logButton());
    fireEvent.click(await screen.findByRole("button", { name: "Save shot" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectFocusSettled("after logging the first shot");
    expect(setup()).toHaveAccessibleName("Finish setting up");
  });

  it("is not shown when nothing is missing, or after Done", () => {
    on("safari");
    installed();
    seedShots(3);
    seedProfile({ ...answers.schedule, ...answers.name, ...answers.start });
    const full = renderApp();
    expect(setup()).toBeNull();
    full.unmount();
    seedProfile({ firstRunDone: true });
    renderApp();
    expect(setup()).toBeNull();
  });

  it("folds to its title and opens again", () => {
    on("safari");
    installed();
    renderApp();
    const toggle = screen.getByRole("button", { name: "Before your first shot" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: NAME })).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole("textbox", { name: NAME })).toBeInTheDocument();
  });
});

describe("Settings: the same row", () => {
  it.each(["safari", "android", "computer"] as const)(
    "says exactly what Home's says, first on the page (%s)",
    (device) => {
      on(device);
      renderApp();
      const home = row()!.textContent;
      goTo("Settings");
      expect(row()!.textContent).toBe(home);
      expect(
        isBefore(row()!, screen.getByRole("heading", { name: "Your journey" })),
      ).toBe(true);
    },
  );
});

describe("the steps", () => {
  const steps = () =>
    within(screen.getByRole("dialog"))
      .getAllByRole("listitem")
      .map((li) => li.textContent!.replace(/\s+/g, " "));

  it("open on this device's tab, and the other devices are one tap away", async () => {
    on("android");
    renderApp();
    openSteps();
    const tab = (name: string) => screen.getByRole("tab", { name });
    expect(tab("Android")).toHaveAttribute("aria-selected", "true");
    expect(steps().some((s) => s.includes("Install and create shortcut"))).toBe(true);
    fireEvent.keyDown(tab("Android"), { key: "ArrowLeft" });
    expect(tab("iPhone")).toHaveAttribute("aria-selected", "true");
    expect(tab("iPhone")).toHaveFocus();
    expect(steps().some((s) => s.includes("Add to Home Screen"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectFocusSettled("after closing the steps");
    expect(screen.getByRole("button", { name: "How to download" })).toHaveFocus();
  });

  it("name every button an iPhone hides, and say why Open as Web App matters", () => {
    on("safari");
    renderApp();
    openSteps();
    const step = (words: string) => steps().find((s) => s.includes(words));
    // What the newest iPhone shows comes first, older ones after.
    expect(step("Share button")).toMatch(
      /^Next to the web address in Safari, tap the three lines , then Share \. If you don’t see three lines, look for the Share button or three dots instead\./,
    );
    expect(step("View More")).toMatch(
      /^Tap View More , then Add to Home Screen \. If there’s no View More, scroll down/,
    );
    expect(step("Open as Web App")).toMatch(
      /^If you see Open as Web App, keep it turned on\. If it’s off, the icon only opens the website, and Safari can still delete your shots\. Then tap Add\./,
    );
  });

  it("draw what an iPhone shows: three lines by the address, then Share in its menu", () => {
    on("safari");
    renderApp();
    openSteps();
    const li = within(screen.getByRole("dialog"))
      .getAllByRole("listitem")
      .find((el) => el.textContent!.includes("three lines"))!;
    const ringed = [...li.querySelectorAll(".install-hit")];
    expect(ringed).toHaveLength(2);
    expect(ringed[0].closest(".pic-address")).toHaveTextContent("my-t-tracker.com");
    expect(ringed[1]).toHaveTextContent("Share");
  });

  it("on Android and a computer, use the names Google, Mozilla and Apple use", () => {
    on("android");
    renderApp();
    openSteps();
    expect(steps().some((s) => s.startsWith("Tap Install and create shortcut."))).toBe(true);
    // Firefox keeps its own button inside More, under another name.
    expect(steps().some((s) => s.includes(
      "If you’re in the Firefox browser, tap More, then Add app to Home screen.",
    ))).toBe(true);
    expect(steps().some((s) => s.startsWith(
      "Tap Install, or Add if you’re in Firefox. If it asks again, tap it once more.",
    ))).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "Computer" }));
    expect(steps().some((s) => s.includes("Install page as app"))).toBe(true);
    expect(steps().some((s) => s.includes("Add to Dock. Then click Add."))).toBe(true);
  });

  it("on an iPhone with shots, starts with a backup and ends with importing it", () => {
    on("safari");
    seedShots(3);
    renderApp();
    const save = vi
      .spyOn(download, "tryDownloadTextFile")
      .mockReturnValue(true);
    openSteps();
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Your 3 shots won’t be in the app yet. To bring them with you, export a backup in step 1 and import it in step 7.",
    );
    expect(steps()).toHaveLength(7);
    expect(steps()[0]).toMatch(/^Export a backup/);
    expect(steps()[6]).toMatch(/Import backup \(JSON\)/);
    fireEvent.click(screen.getByRole("button", { name: /Export backup/ }));
    expect(JSON.parse(save.mock.calls[0][0]).shots).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Exported/ })).toBeInTheDocument();
  });

  it("says so when the backup could not be saved", () => {
    on("safari");
    seedShots(1);
    renderApp();
    vi.spyOn(download, "tryDownloadTextFile").mockReturnValue(false);
    openSteps();
    fireEvent.click(screen.getByRole("button", { name: /Export backup/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn’t save the file/);
    expect(screen.queryByRole("button", { name: /Exported/ })).toBeNull();
  });

  it("leaves the backup steps out when there is nothing to bring", () => {
    on("safari");
    renderApp();
    openSteps();
    expect(steps()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /Export backup/ })).toBeNull();
  });

  it("asks for no backup on Android, where the app keeps the browser's shots", () => {
    on("android");
    seedShots(3);
    renderApp();
    openSteps();
    expect(screen.queryByRole("button", { name: /Export backup/ })).toBeNull();
    expect(steps().at(-1)).toContain(
      "Any shots you’ve already logged will be there too.",
    );
  });

  // "Logged shots in Safari" reads as being logged in to Safari (Alec,
  // 2026-12-26).
  it("never sound like logging in to a browser", () => {
    on("android");
    renderApp();
    openSteps();
    for (const tab of ["iPhone", "Android", "Computer"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      expect(steps().join(" ")).not.toMatch(/logged [^.]*\bin (Safari|a different browser)/);
    }
    expect(steps().join(" ")).toContain(
      "If you have shots in Safari you want to bring over, export a JSON backup.",
    );
  });

  it.each(["Home", "Settings"] as const)(
    "take you to the part of Settings they name (from %s)",
    async (from) => {
      on("safari");
      for (const [link, heading] of [
        ["in Settings", "Appearance"],
        ["export a backup", "Your data"],
      ]) {
        const view = renderApp();
        if (from === "Settings") goTo("Settings");
        openSteps();
        fireEvent.click(screen.getByRole("button", { name: link }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() =>
          expect(screen.getByRole("heading", { name: heading })).toHaveFocus(),
        );
        view.unmount();
      }
    },
  );
});

// Decided with Alec (2026-12-23) from a prototype: each button says what it is
// for, instead of paragraphs above them, and none is filled in, because a teal
// fill already means "selected" in this app.
describe("Settings: Your data", () => {
  const dataSection = () =>
    screen.getByRole("heading", { name: "Your data" }).parentElement!;

  it.each([
    ["safari", true, "deleting it deletes all your shots"],
    ["safari", false, "deleting it deletes all your shots"],
    // The browser may still have them there.
    ["android", true, "deleting it can delete all your shots"],
    ["computer", false, "deleting it can delete all your shots"],
  ] as const)(
    "opens with what deleting the app does (%s, installed: %s)",
    (device, app, words) => {
      on(device);
      if (app) installed();
      renderApp();
      goTo("Settings");
      expect(
        screen.getByRole("heading", { name: "Your data" }).nextElementSibling!
          .textContent,
      ).toBe(
        `Since this app is totally private, ${words}. Export a backup first.`,
      );
    },
  );

  it("says what each button is for, backup first", () => {
    on("safari");
    renderApp();
    goTo("Settings");
    const buttons = within(dataSection()).getAllByRole("button");
    const said: [string, string][] = [
      ["Export backup (JSON)", "Keeps all your data. Works on any device."],
      ["Import backup (JSON)", "Brings your data back into the app."],
      [
        "Export spreadsheet (CSV)",
        "Easy to read and share with a healthcare provider. Can’t be imported.",
      ],
    ];
    expect(buttons).toHaveLength(said.length);
    said.forEach(([name, what], i) => {
      // The name alone is the button's name, so voice control and a screen
      // reader's list of buttons stay short.
      expect(buttons[i]).toHaveAccessibleName(name);
      expect(buttons[i]).toHaveAccessibleDescription(what);
      expect(buttons[i]).toHaveTextContent(name + what);
    });
  });

  it("says where to keep a backup", () => {
    on("safari");
    renderApp();
    goTo("Settings");
    expect(dataSection()).toHaveTextContent(
      "Keep backups somewhere private that you’ll remember. They’re not encrypted.",
    );
  });
});
