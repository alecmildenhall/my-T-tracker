// The one moment a milestone gets, on top of the message: once per milestone,
// when Home is really in front of you, and never in the way.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Greeting } from "../Greeting";
import { ShotsProvider } from "../../context/ShotsContext";
import { ProfileProvider } from "../../context/ProfileContext";
import { STORAGE_KEYS } from "../../storageKeys";
import { registerDialog } from "../../utils/dialogStack";

const seed = (p: Record<string, unknown>) =>
  localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(p));
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.profile) ?? "{}");
const page = (acknowledged = false) => (
  <ShotsProvider>
    <ProfileProvider>
      <Greeting acknowledged={acknowledged} />
    </ProfileProvider>
  </ShotsProvider>
);
const settle = () => act(() => vi.advanceTimersByTime(1000));
const stars = () => document.querySelectorAll(".cheer-stars svg").length;
const scraps = () => document.querySelectorAll(".cheer-scrap").length;
let visibility: DocumentVisibilityState = "visible";
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};
const at = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00`));

beforeEach(() => {
  localStorage.clear();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.useFakeTimers();
  at("2026-07-26");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const MONTHS_3 = "2026-04-26";
const YEAR_1 = "2025-07-26";

describe("milestone celebration", () => {
  it("draws the line and stars for a month, without confetti", () => {
    seed({ startDate: MONTHS_3 });
    render(page());
    settle();
    expect(document.querySelector(".title-wave__line--drawn")).not.toBeNull();
    expect(stars()).toBeGreaterThan(0);
    expect(scraps()).toBe(0);
  });

  it("adds confetti for a whole year", () => {
    seed({ startDate: YEAR_1 });
    render(page());
    settle();
    expect(stars()).toBeGreaterThan(0);
    expect(scraps()).toBeGreaterThan(0);
  });

  it("does not add confetti for a year and a half", () => {
    seed({ startDate: "2025-01-26" });
    render(page());
    settle();
    expect(stars()).toBeGreaterThan(0);
    expect(scraps()).toBe(0);
  });

  it("plays once: remembers it, and stays quiet the next time Home opens", () => {
    seed({ startDate: YEAR_1, preferredName: "Lou" });
    const first = render(page());
    settle();
    expect(stored()).toEqual({
      startDate: YEAR_1,
      preferredName: "Lou",
      celebratedMilestone: "2026-07-26",
    });
    first.unmount();
    render(page());
    settle();
    expect(stars()).toBe(0);
    expect(scraps()).toBe(0);
    expect(screen.getByText("Congrats on 1 year on T, Lou!")).toBeInTheDocument();
  });

  it("plays again for the next milestone", () => {
    seed({ startDate: MONTHS_3, celebratedMilestone: "2026-06-26" });
    render(page());
    settle();
    expect(stars()).toBeGreaterThan(0);
    expect(stored().celebratedMilestone).toBe("2026-07-26");
  });

  it("still plays the real milestone after a wrong start date is corrected", () => {
    // 3 months was celebrated a month early, from a date typed a month too soon.
    seed({ startDate: MONTHS_3, celebratedMilestone: "2026-06-26" });
    render(page());
    settle();
    expect(stars()).toBeGreaterThan(0);
  });

  it("does nothing when no milestone is showing", () => {
    seed({ startDate: "2026-04-10" }); // 3 months was 16 days ago
    render(page());
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
  });

  it("does not play while the start date is being typed on Home", () => {
    render(page());
    settle();
    act(() => {
      seed({ startDate: YEAR_1 });
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: STORAGE_KEYS.profile,
          newValue: localStorage.getItem(STORAGE_KEYS.profile),
          storageArea: localStorage,
        }),
      );
    });
    settle();
    expect(screen.getByText("Congrats on 1 year on T!")).toBeInTheDocument();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
  });

  it("waits while a field on Home is being filled in", () => {
    seed({ startDate: YEAR_1 });
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    render(page());
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
    field.remove();
    setVisibility("visible");
    settle();
    expect(stars()).toBeGreaterThan(0);
  });

  it("waits for the app to be on screen", () => {
    visibility = "hidden";
    seed({ startDate: YEAR_1 });
    render(page());
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
    setVisibility("visible");
    settle();
    expect(stars()).toBeGreaterThan(0);
  });

  it("waits if the app is put away before it starts", () => {
    seed({ startDate: YEAR_1 });
    render(page());
    setVisibility("hidden");
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
  });

  it("waits while a form covers Home", () => {
    const dialog = document.body.appendChild(document.createElement("div"));
    const leave = registerDialog(dialog);
    seed({ startDate: YEAR_1 });
    render(page());
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
    leave();
    dialog.remove();
    setVisibility("hidden");
    setVisibility("visible");
    settle();
    expect(stars()).toBeGreaterThan(0);
  });

  it("waits while the greeting is scrolled off the screen", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: -90, bottom: -50, left: 0, right: 0, width: 0, height: 40, x: 0, y: -90,
      toJSON: () => ({}),
    });
    seed({ startDate: YEAR_1 });
    render(page());
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
  });

  it("notices a new day when an app left open is opened again", () => {
    at("2026-07-25");
    seed({ startDate: YEAR_1, celebratedMilestone: "2026-06-26" });
    render(page());
    settle();
    expect(stars()).toBe(0);
    setVisibility("hidden");
    at("2026-07-26");
    setVisibility("visible");
    settle();
    expect(screen.getByText("Congrats on 1 year on T!")).toBeInTheDocument();
    expect(stars()).toBeGreaterThan(0);
  });

  it("clears itself away when it ends, and keeps the message", () => {
    seed({ startDate: YEAR_1 });
    render(page());
    settle();
    const star = document.querySelector(".cheer-stars svg")!;
    const end = (animationName: string) => {
      const e = new Event("animationend", { bubbles: true });
      Object.assign(e, { animationName });
      fireEvent(star, e);
    };
    end("cheer-pop");
    expect(stars()).toBeGreaterThan(0);
    end("cheer-out");
    expect(stars()).toBe(0);
    expect(scraps()).toBe(0);
    expect(screen.getByText("Congrats on 1 year on T!")).toBeInTheDocument();
  });

  it("does not start over after a shot logged while it played", () => {
    seed({ startDate: YEAR_1 });
    const { rerender } = render(page());
    settle();
    expect(stars()).toBeGreaterThan(0);
    rerender(page(true));
    rerender(page(false));
    settle();
    expect(stars()).toBe(0);
    expect(scraps()).toBe(0);
  });

  it("is hidden from screen readers and adds no words", () => {
    seed({ startDate: YEAR_1 });
    const { container } = render(page());
    settle();
    for (const part of container.querySelectorAll(".cheer-stars, .cheer-scraps")) {
      expect(part).toHaveAttribute("aria-hidden", "true");
    }
    expect(container.textContent).toBe("Congrats on 1 year on T!");
  });

  it("never decorates “Logged for you.”", () => {
    seed({ startDate: YEAR_1 });
    render(page(true));
    settle();
    expect(stars()).toBe(0);
    expect(stored().celebratedMilestone).toBeUndefined();
  });
});
