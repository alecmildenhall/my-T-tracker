import { act, fireEvent, render, screen } from "@testing-library/react";
import { Profiler, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistorySegments, type HistorySegment } from "../../components/HistorySegments";
import { InstallSheet } from "../../components/InstallSheet";
import { TabBar } from "../../components/TabBar";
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
});
