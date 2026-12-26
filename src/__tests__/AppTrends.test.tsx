// The History tab's Trends segment, as App wires it: which segment you land on,
// how Home reaches it, and that editing a shot from a chart opens the real log
// sheet and brings you back to the chart.
import { describe, it, expect, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
  act,
} from "@testing-library/react";
import App from "../App";
import { ShotsProvider } from "../context/ShotsContext";
import { ProfileProvider } from "../context/ProfileContext";
import { StorageHealthProvider } from "../context/StorageHealthContext";
import type { ShotEntry } from "../types/shot";
import { STORAGE_KEYS } from "../storageKeys";
import { addDaysCivil } from "../utils/schedule";
import { formatDateForDisplay, todayLocalISO } from "../utils/datetime";
import { expectFocusSettled } from "../test/focus";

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

const seedShots = (shots: ShotEntry[]) =>
  localStorage.setItem(STORAGE_KEYS.shots, JSON.stringify(shots));
const seedRolling = () =>
  localStorage.setItem(
    STORAGE_KEYS.profile,
    JSON.stringify({ intervalDays: 7, scheduleMode: "rolling" }),
  );

const goTo = (tab: "Home" | "Trends" | "Settings") =>
  fireEvent.click(
    within(screen.getByRole("navigation")).getByRole("button", { name: tab }),
  );

const segment = (name: "Trends" | "History") =>
  screen.getByRole("tab", { name });

const sheetGone = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), {
    timeout: 3000,
  });

// Relative to the real today, so the 6-month default range always holds them.
const today = todayLocalISO();
const ago = (n: number) => addDaysCivil(today, -n);
const shots: ShotEntry[] = [
  { id: "a", date: ago(21) },
  { id: "b", date: ago(14), plannedFor: ago(14), offDays: "none" },
  { id: "c", date: ago(5), plannedFor: ago(7), offDays: "right-before" },
];

beforeEach(() => localStorage.clear());

describe("App — History tab segments", () => {
  it("opens the History tab on Trends", () => {
    seedShots(shots);
    renderApp();
    goTo("Trends");
    expect(segment("Trends")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("3 shots logged in total.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Search notes/)).not.toBeInTheDocument();
  });

  it("switches to the list with the History segment", () => {
    seedShots(shots);
    renderApp();
    goTo("Trends");
    fireEvent.click(segment("History"));
    expect(segment("History")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByPlaceholderText(/Search notes/)).toBeInTheDocument();
  });

  it("moves between the segments with the arrow keys, as tabs do", () => {
    seedShots(shots);
    renderApp();
    goTo("Trends");
    segment("Trends").focus();
    fireEvent.keyDown(segment("Trends"), { key: "ArrowRight" });
    expect(segment("History")).toHaveFocus();
    expect(segment("History")).toHaveAttribute("aria-selected", "true");
  });

  it("'See all' on the Home teaser opens the list, not the charts", () => {
    seedShots(shots);
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: /See all/ }));
    expect(segment("History")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByPlaceholderText(/Search notes/)).toBeInTheDocument();
  });
});

describe("App — Home has no shot count", () => {
  // Decided 2026-12-18: a count on the first screen is seen on every open,
  // and counting reframes the shot as output. It lives on Trends, where you
  // go on purpose to look at your data.
  it("shows no shot count on Home, and keeps it on Trends", () => {
    seedShots(shots);
    renderApp();
    expect(screen.queryByText(/shots? logged/)).toBeNull();
    goTo("Trends");
    expect(screen.getByText("3 shots logged in total.")).toBeInTheDocument();
  });
});

describe("App — last shot on Home", () => {
  const when = (d: string) => formatDateForDisplay(d, today);

  it("names the date and site of the most recent shot", () => {
    seedShots([
      { id: "a", date: ago(14), injectionSitePosition: "left", injectionSite: "glute" },
      { id: "b", date: ago(7), injectionSitePosition: "right", injectionSite: "glute" },
    ]);
    renderApp();
    expect(
      screen.getByText(`Your last shot was on ${when(ago(7))}, in your right glute.`),
    ).toBeInTheDocument();
  });

  it("gives just the date when the most recent shot has no site", () => {
    seedShots([
      { id: "a", date: ago(14), injectionSitePosition: "left", injectionSite: "glute" },
      { id: "b", date: ago(7) },
    ]);
    renderApp();
    expect(screen.getByText(`Your last shot was on ${when(ago(7))}.`)).toBeInTheDocument();
  });

  it("sits under the greeting and above Log a shot, so it is read before logging", () => {
    seedShots([{ id: "a", date: ago(7), injectionSite: "thigh" }]);
    renderApp();
    const line = screen.getByText(/^Your last shot was on/);
    const log = screen.getByRole("button", { name: /Log a shot/ });
    expect(line.compareDocumentPosition(log) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is not there with no shots", () => {
    renderApp();
    expect(screen.queryByText(/Your last shot was/)).toBeNull();
  });

  it("is not on the Trends tab", () => {
    seedShots([{ id: "a", date: ago(7), injectionSite: "thigh" }]);
    renderApp();
    goTo("Trends");
    expect(screen.queryByText(/Your last shot was/)).toBeNull();
  });
});

describe("App — editing from a chart", () => {
  const openSeeThisShot = () => {
    goTo("Trends");
    const s = screen.getByRole("slider", { name: /timing/i });
    fireEvent.keyDown(s, { key: "End" });
    fireEvent.click(screen.getByRole("button", { name: /See this shot$/ }));
    return screen.getByRole("dialog");
  };

  it("opens the full log sheet and comes back to Trends when it closes", async () => {
    seedShots(shots);
    seedRolling();
    renderApp();
    const details = openSeeThisShot();
    fireEvent.click(
      within(details).getByRole("button", { name: "Edit this shot" }),
    );
    const sheet = screen.getByRole("dialog", { name: "Edit shot" });
    // The real form, not a cut-down copy of it.
    expect(within(sheet).getByLabelText(/Notes/)).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    await sheetGone();
    expect(segment("Trends")).toHaveAttribute("aria-selected", "true");
    await expectFocusSettled("after the editor opened from Trends closes");
    expect(screen.getByRole("button", { name: /See this shot$/ })).toHaveFocus();
  });

  it("lands on the field that was added", () => {
    seedShots(shots);
    seedRolling();
    renderApp();
    const details = openSeeThisShot();
    fireEvent.click(within(details).getByRole("button", { name: "Add dose" }));
    expect(screen.getByRole("spinbutton", { name: /Dose/ })).toHaveFocus();
  });

  it.each([
    "Injection pain at the shot site",
    "Bleeding at the shot site",
  ])("lands on the first answer of a question that was added: %s", (question) => {
    seedShots(shots);
    seedRolling();
    renderApp();
    const details = openSeeThisShot();
    fireEvent.click(
      within(details).getByRole("button", { name: `Add ${question.toLowerCase()}` }),
    );
    expect(
      within(
        screen.getByRole("group", { name: question }),
      ).getByRole("radio", { name: "None" }),
    ).toHaveFocus();
  });
});

describe("App — how a shot was sore is answered from the next shot", () => {
  it("opens the NEXT shot's sheet from Add, and saves the answer on this shot", async () => {
    seedShots(shots);
    seedRolling();
    renderApp();
    goTo("Trends");
    const s = screen.getByRole("slider", { name: /timing/i });
    fireEvent.keyDown(s, { key: "End" });
    fireEvent.keyDown(s, { key: "ArrowLeft" }); // shot b
    fireEvent.click(screen.getByRole("button", { name: /See this shot$/ }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Add how long was it sore/i,
      }),
    );
    const sheet = screen.getByRole("dialog", { name: "Edit shot" });
    // Shot c's sheet, asking about shot b.
    expect(within(sheet).getByLabelText("Date")).toHaveValue(ago(5));
    const first = within(sheet).getByRole("radio", { name: "Not sore" });
    expect(first).toHaveFocus();
    fireEvent.click(within(sheet).getByRole("radio", { name: "Several days" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Update shot" }));
    await sheetGone();

    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.shots) as string,
    ) as ShotEntry[];
    expect(stored.find((x) => x.id === "b")?.afterSoreness).toBe("several-days");
    expect(stored.find((x) => x.id === "c")?.afterSoreness).toBeUndefined();
  });
});

describe("App — scrubbing the timing chart is not a back swipe", () => {
  // useSwipeBack listens on window for a quick left-to-right touch, which is
  // exactly what scrubbing the chart rightwards looks like. Without excluding
  // the chart, dragging through your shots took you to Home.
  const touch = (x: number, y: number, target: EventTarget) =>
    ({ clientX: x, clientY: y, target }) as unknown as Touch;
  const fire = (type: string, touches: Touch[], changed: Touch[] = touches) => {
    const e = new Event(type) as TouchEvent;
    Object.assign(e, { touches, changedTouches: changed });
    act(() => {
      window.dispatchEvent(e);
    });
  };
  const swipeRight = (target: EventTarget) => {
    fire("touchstart", [touch(40, 400, target)]);
    fire("touchend", [], [touch(240, 405, target)]);
  };

  it("stays on Trends when the swipe starts on the chart", () => {
    seedShots(shots);
    seedRolling();
    renderApp();
    goTo("Trends");
    swipeRight(screen.getByRole("slider"));
    expect(segment("Trends")).toHaveAttribute("aria-selected", "true");
  });

  it("stays on Trends when the swipe starts on the dose chart", () => {
    // Alec asked for this one by name: every chart you drag along is exempt.
    seedShots([
      { id: "d1", date: ago(21), injectionSite: "glute", injectionSitePosition: "left", doseMg: 50 },
      { id: "d2", date: ago(14), injectionSite: "glute", injectionSitePosition: "right", doseMg: 50 },
      { id: "d3", date: ago(7), injectionSite: "glute", injectionSitePosition: "left", doseMg: 60 },
    ]);
    seedRolling();
    renderApp();
    goTo("Trends");
    swipeRight(screen.getByRole("slider", { name: /dose/i }));
    expect(segment("Trends")).toHaveAttribute("aria-selected", "true");
  });

  it("still goes Home when the same swipe starts off the chart", () => {
    // The control: proves the gesture above was one that would have fired.
    seedShots(shots);
    seedRolling();
    renderApp();
    goTo("Trends");
    swipeRight(screen.getByText("3 shots logged in total."));
    expect(screen.queryByRole("tab", { name: "Trends" })).toBeNull();
  });
});

describe("App — the opt-in fields on See this shot", () => {
  // The details sheet lists the log form's questions, so a field that is on
  // belongs there too, named as the user named it, with Add landing on it.
  const seedProfile = (p: object) =>
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ intervalDays: 7, scheduleMode: "rolling", ...p }),
    );
  const openLatest = () => {
    goTo("Trends");
    const s = screen.getByRole("slider", { name: /timing/i });
    fireEvent.keyDown(s, { key: "End" });
    fireEvent.click(screen.getByRole("button", { name: /See this shot$/ }));
    return screen.getByRole("dialog");
  };
  const withAnswers: ShotEntry[] = [
    { id: "a", date: ago(14), plannedFor: ago(14) },
    {
      id: "b",
      date: ago(7),
      plannedFor: ago(7),
      bleeding: "light",
    },
  ];

  it("shows each field that is on, with a blank as not answered", () => {
    seedShots(withAnswers);
    seedProfile({ bleedingOn: true, crampingOn: true });
    renderApp();
    const d = openLatest();
    const row = (term: string) =>
      within(d).getByText(term, { selector: "dt" }).parentElement!;
    expect(within(row("Menstrual bleeding")).getByText("Light")).toBeInTheDocument();
    expect(within(row("Pelvic cramping")).getByText("Not answered")).toBeInTheDocument();
  });

  it("shows nothing for a field that is off, even with an answer stored", () => {
    seedShots(withAnswers);
    seedProfile({});
    renderApp();
    const d = openLatest();
    expect(within(d).queryByText("Menstrual bleeding")).toBeNull();
    expect(within(d).queryByText("Light")).toBeNull();
    expect(within(d).queryByText("Pelvic cramping")).toBeNull();
  });

  it("lands on the field's first answer when it is added", () => {
    seedShots(withAnswers);
    seedProfile({ crampingOn: true });
    renderApp();
    const d = openLatest();
    fireEvent.click(within(d).getByRole("button", { name: "Add pelvic cramping" }));
    const sheet = screen.getByRole("dialog", { name: "Edit shot" });
    const cramping = within(sheet).getByRole("group", { name: /^Any pelvic cramping/ });
    expect(within(cramping).getByRole("radio", { name: "None" })).toHaveFocus();
  });

  it("offers no Add after a same-day previous shot, where the sheet does not ask", () => {
    seedShots([
      { id: "a", date: ago(7), time: "08:00", plannedFor: ago(7) },
      { id: "b", date: ago(7), time: "20:00", plannedFor: ago(7) },
    ]);
    seedProfile({ bleedingOn: true });
    renderApp();
    goTo("Trends");
    fireEvent.click(screen.getByRole("tab", { name: "Trends" }));
    // The later shot of the day (b): its previous shot is the morning one, the
    // same day, so nothing is asked. (The morning one is shot n=1 and asks
    // about the days before it, like any first shot. Before 2026-12-18 this
    // test opened that one and relied on it finding b as its previous shot.)
    const s = screen.getByRole("slider", { name: /timing/i });
    fireEvent.keyDown(s, { key: "End" });
    // Both of the day's shots are listed; the second is the one with no question.
    fireEvent.click(screen.getAllByRole("button", { name: /See this shot$/ })[1]);
    const d = screen.getByRole("dialog");
    expect(within(d).queryByRole("button", { name: "Add bleeding" })).toBeNull();
  });
});

describe("App — bleeding and cramping in Trends", () => {
  const touch = (x: number, y: number, target: EventTarget) =>
    ({ clientX: x, clientY: y, target }) as unknown as Touch;
  const fire = (type: string, touches: Touch[], changed: Touch[] = touches) => {
    const e = new Event(type) as TouchEvent;
    Object.assign(e, { touches, changedTouches: changed });
    act(() => {
      window.dispatchEvent(e);
    });
  };
  const swipeRight = (target: EventTarget) => {
    fire("touchstart", [touch(40, 400, target)]);
    fire("touchend", [], [touch(240, 405, target)]);
  };
  const fieldShots: ShotEntry[] = [
    { id: "f1", date: ago(21), bleeding: "light", cramping: "mild" },
    { id: "f2", date: ago(14), bleeding: "none", cramping: "severe" },
    { id: "f3", date: ago(7), bleeding: "spotting" },
  ];

  it("stays on Trends when a swipe starts on the bleeding and cramping chart", () => {
    seedShots(fieldShots);
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ scheduleMode: "none", bleedingOn: true, crampingOn: true }),
    );
    renderApp();
    goTo("Trends");
    swipeRight(screen.getByRole("slider", { name: /bleeding and cramping/i }));
    expect(segment("Trends")).toHaveAttribute("aria-selected", "true");
    // The control: the same swipe off the chart does go Home.
    swipeRight(screen.getByText("3 shots logged in total."));
    expect(screen.queryByRole("tab", { name: "Trends" })).toBeNull();
  });

  it("stays on Trends when a swipe starts on the strips under the timing dots", () => {
    seedShots(fieldShots.map((s) => ({ ...s, plannedFor: s.date })));
    localStorage.setItem(
      STORAGE_KEYS.profile,
      JSON.stringify({ intervalDays: 7, scheduleMode: "rolling", bleedingOn: true, crampingOn: true }),
    );
    renderApp();
    goTo("Trends");
    const bars = screen
      .getByRole("slider", { name: /timing/i })
      .querySelector('[data-strip="cramping"]') as Element;
    expect(bars).not.toBeNull();
    swipeRight(bars);
    expect(segment("Trends")).toHaveAttribute("aria-selected", "true");
  });
});
