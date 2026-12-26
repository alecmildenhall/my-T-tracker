import { act, fireEvent, render, screen } from "@testing-library/react";
import { Profiler, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistorySegments, type HistorySegment } from "../../components/HistorySegments";
import { InstallSheet } from "../../components/InstallSheet";
import { TabBar } from "../../components/TabBar";
import { withFocusGuard } from "../../test/focus";
import { NO_CLICK_MS } from "../useHeldPress";
import type { View } from "../../types/view";

const Bar = () => {
  const [view, setView] = useState<View>("home");
  return <TabBar view={view} onNavigate={setView} />;
};

const Segments = () => {
  const [segment, setSegment] = useState<HistorySegment>("trends");
  return (
    <HistorySegments segment={segment} onChange={setSegment}>
      charts
    </HistorySegments>
  );
};

const Install = () => (
  <InstallSheet
    shots={[]}
    profile={{}}
    appIcon="shot"
    onClose={() => {}}
    onGoToSettings={() => {}}
    returnFocusRef={{ current: null }}
  />
);

const held = (el: Element) => el.hasAttribute("data-held");
const selected = (el: Element) =>
  el.getAttribute("aria-current") === "page" ||
  el.getAttribute("aria-selected") === "true";

const finger = { pointerId: 1, pointerType: "touch", button: 0 };

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe.each([
  { name: "the tab bar", Tabs: Bar, role: "button", tap: "Settings", other: "Trends" },
  { name: "Trends / History", Tabs: Segments, role: "tab", tap: "History", other: "Trends" },
  { name: "the install steps", Tabs: Install, role: "tab", tap: "Android", other: "iPhone" },
])("a pressed tab in $name", ({ Tabs, role, tap, other }) => {
  /** Whether the tab looked selected after each commit, so a blank frame
   *  between two renders shows up, not only the state the test ends on. */
  const setup = () => {
    const lit: boolean[] = [];
    const find = (name: string) => screen.getByRole(role, { name });
    render(
      <Profiler
        id="tabs"
        onRender={() => {
          const el = screen.queryByRole(role, { name: tap });
          if (el) lit.push(held(el) || selected(el));
        }}
      >
        <Tabs />
      </Profiler>,
    );
    lit.length = 0;
    return { tab: find(tap), otherTab: find(other), lit };
  };

  it("stays lit from the touch until it is the selected one", () => {
    const { tab, lit } = setup();
    expect(selected(tab)).toBe(false);

    fireEvent.pointerDown(tab, finger);
    expect(held(tab)).toBe(true);

    // The finger is up and the tap has not arrived: this was the blank moment.
    fireEvent.pointerUp(tab, finger);
    act(() => void vi.advanceTimersByTime(50));
    expect(held(tab)).toBe(true);

    fireEvent.click(tab);
    expect(selected(tab)).toBe(true);
    expect(held(tab)).toBe(false);
    expect(lit.length).toBeGreaterThanOrEqual(2);
    expect(lit).not.toContain(false);
  });

  it("goes out at once when the press turns into a scroll", () => {
    const { tab } = setup();
    fireEvent.pointerDown(tab, finger);
    fireEvent.pointerCancel(tab, finger);
    expect(held(tab)).toBe(false);
  });

  it("goes out 300 ms after a lift that was not a tap, even off the tab", () => {
    const { tab } = setup();
    fireEvent.pointerDown(tab, finger);
    // However long the finger rests, the wait starts when it lifts.
    act(() => void vi.advanceTimersByTime(1000));
    expect(held(tab)).toBe(true);
    fireEvent.pointerUp(window, finger);
    act(() => void vi.advanceTimersByTime(299));
    expect(held(tab)).toBe(true);
    act(() => void vi.advanceTimersByTime(1));
    expect(held(tab)).toBe(false);
    expect(selected(tab)).toBe(false);
  });

  it("does not let an earlier lift put out a new press", () => {
    const { tab } = setup();
    fireEvent.pointerDown(tab, finger);
    fireEvent.pointerUp(tab, finger);
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.pointerDown(tab, { ...finger, pointerId: 2 });
    act(() => void vi.advanceTimersByTime(1000));
    expect(held(tab)).toBe(true);
  });

  it("follows the newest finger only", () => {
    const { tab, otherTab } = setup();
    fireEvent.pointerDown(otherTab, finger);
    fireEvent.pointerDown(tab, { ...finger, pointerId: 2 });
    expect(held(otherTab)).toBe(false);
    fireEvent.pointerCancel(otherTab, finger);
    expect(held(tab)).toBe(true);
    fireEvent.pointerCancel(tab, { ...finger, pointerId: 2 });
    expect(held(tab)).toBe(false);
  });

  it("ignores a right click, which never becomes a tap", () => {
    const { tab } = setup();
    fireEvent.pointerDown(tab, { pointerId: 1, pointerType: "mouse", button: 2 });
    expect(held(tab)).toBe(false);
    // On a Mac, Ctrl and a click is a right click that says button 0.
    fireEvent.pointerDown(tab, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      ctrlKey: true,
    });
    expect(held(tab)).toBe(false);
  });

  // An iPhone sends the touch and the tap separately, and drops the tap when the
  // finger slides a little, rests, or lands as the page settles. The tab lit up
  // and nothing changed (seen on an iPhone, 2026-12-26).
  describe("when the phone never sends the tap", () => {
    /** jsdom has no layout, so the tab is given a place on the screen. */
    const place = (tab: Element) =>
      vi
        .spyOn(tab, "getBoundingClientRect")
        .mockReturnValue(new DOMRect(100, 700, 110, 52));
    const at = (clientX: number, clientY: number) => ({
      ...finger,
      clientX,
      clientY,
    });

    /** The wait for a tap that is not coming. */
    const wait = (ms = NO_CLICK_MS) => act(() => void vi.advanceTimersByTime(ms));

    it("switches when the finger lifts on the tab, without going blank", () => {
      const { tab, lit } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(162, 735));
      wait();
      expect(selected(tab)).toBe(true);
      expect(held(tab)).toBe(false);
      expect(lit).not.toContain(false);
    });

    it("switches however long the finger rested", () => {
      const { tab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(150, 720));
      wait(2000);
      fireEvent.pointerUp(tab, at(150, 720));
      wait();
      expect(selected(tab)).toBe(true);
    });

    // The tap presses whatever is under the finger when it arrives, so the page
    // must not have moved by then.
    it("changes nothing before the tap has had time to arrive", () => {
      const { tab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 720));
      wait(NO_CLICK_MS - 1);
      expect(selected(tab)).toBe(false);
      expect(held(tab)).toBe(true);
    });

    it("ignores that touch's tap if it comes late, wherever it lands", () => {
      const { tab } = setup();
      place(tab);
      const pressed = vi.fn();
      const button = document.createElement("button");
      button.addEventListener("click", pressed);
      document.body.append(button);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 720));
      wait();
      // A keyboard's click (detail 0) is not the finger's.
      fireEvent.click(button, { detail: 0 });
      expect(pressed).toHaveBeenCalledTimes(1);
      fireEvent.click(button, { detail: 1 });
      expect(pressed).toHaveBeenCalledTimes(1);
      // Only that one, and never a new touch's.
      fireEvent.click(button, { detail: 1 });
      expect(pressed).toHaveBeenCalledTimes(2);

      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 720));
      wait();
      fireEvent.pointerDown(button, finger);
      fireEvent.click(button, { detail: 1 });
      expect(pressed).toHaveBeenCalledTimes(3);
      button.remove();
    });

    it("gives way to a new touch somewhere else", () => {
      const { tab } = setup();
      place(tab);
      const pressed = vi.fn();
      const button = document.createElement("button");
      button.addEventListener("click", pressed);
      document.body.append(button);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 720));
      wait(100);
      fireEvent.pointerDown(button, { ...finger, pointerId: 2 });
      expect(held(tab)).toBe(false);
      wait();
      fireEvent.click(button);
      expect(pressed).toHaveBeenCalledTimes(1);
      expect(selected(tab)).toBe(false);
      button.remove();
    });

    it("does not switch back after a tap and then another tab", () => {
      const { tab, otherTab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 720));
      fireEvent.click(tab);
      fireEvent.click(otherTab);
      wait();
      expect(selected(otherTab)).toBe(true);
    });

    // Switching can take away the field you were typing in, and with no tap
    // nothing else would move focus off it.
    it("puts focus on the tab, not nowhere", () => {
      const { tab } = setup();
      place(tab);
      const field = document.createElement("input");
      // Beside the tab: an open dialog takes focus back from outside it.
      tab.parentElement!.append(field);
      field.focus();
      withFocusGuard("lifting on a tab", () => {
        fireEvent.pointerDown(tab, at(150, 720));
        fireEvent.pointerUp(tab, at(150, 720));
        wait();
        field.remove();
      });
      expect(document.activeElement).toBe(tab);
    });

    it("does not switch when the finger slid off the tab to change its mind", () => {
      const { tab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 690));
      wait();
      expect(selected(tab)).toBe(false);
    });

    it("leaves a swipe that stays on one wide tab to the swipe", () => {
      const { tab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(110, 720));
      fireEvent.pointerUp(tab, at(190, 720));
      wait();
      expect(selected(tab)).toBe(false);
    });

    it("does not switch for another finger, or a cancelled touch", () => {
      const { tab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, at(150, 720));
      fireEvent.pointerUp(tab, { ...at(150, 720), pointerId: 2 });
      wait();
      expect(selected(tab)).toBe(false);
      fireEvent.pointerCancel(tab, at(150, 720));
      fireEvent.pointerUp(tab, at(150, 720));
      wait();
      expect(selected(tab)).toBe(false);
    });

    it("leaves a mouse to its click", () => {
      const { tab } = setup();
      place(tab);
      fireEvent.pointerDown(tab, { ...at(150, 720), pointerType: "mouse" });
      fireEvent.pointerUp(tab, { ...at(150, 720), pointerType: "mouse" });
      wait();
      expect(selected(tab)).toBe(false);
      fireEvent.click(tab);
      expect(selected(tab)).toBe(true);
    });
  });
});
