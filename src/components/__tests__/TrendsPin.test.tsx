import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { PinLane } from "../TrendsPin";

const rect = (l: number, w: number) =>
  ({ left: l, right: l + w, top: 0, bottom: 10, width: w, height: 10, x: l, y: 0, toJSON: () => ({}) }) as DOMRect;

describe("PinLane — a bar callout follows its bar", () => {
  it("re-measures where the bar is when the chart's width changes, not where it was when tapped", () => {
    const bar = document.createElement("span");
    document.body.appendChild(bar);
    let barLeft = 100;
    bar.getBoundingClientRect = () => rect(barLeft, 20);
    const pick = () => ({
      cx: 0,
      anchor: () => bar,
      text: "Right before: 2 of 5 shots.",
      rest: () => ({ top: 0, height: 20 }),
    });
    const { container, rerender } = render(
      <PinLane W={300} hint="Tap a bar to see the number of shots." testId="t" pick={pick()} />,
    );
    const lane = container.querySelector(".pin__lane") as HTMLElement;
    lane.getBoundingClientRect = () => rect(0, 300);
    rerender(<PinLane W={301} hint="Tap a bar to see the number of shots." testId="t" pick={pick()} />);
    const pin = () => container.querySelector(".pin") as HTMLElement;
    const leaderAt = () => parseFloat(pin().style.left || "0") + parseFloat(pin().style.getPropertyValue("--leader"));
    expect(leaderAt()).toBe(110);
    // Rotate the phone: the columns move, the lane widens.
    barLeft = 250;
    lane.getBoundingClientRect = () => rect(0, 600);
    rerender(<PinLane W={600} hint="Tap a bar to see the number of shots." testId="t" pick={pick()} />);
    expect(leaderAt()).toBe(260);
    bar.remove();
  });
});
