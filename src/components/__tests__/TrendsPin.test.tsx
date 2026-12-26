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

describe("PinLane — said once to a screen reader", () => {
  const lane = (reserve: React.ComponentProps<typeof PinLane>["reserve"]) =>
    render(<PinLane W={300} hint="Hint" testId="t" reserve={reserve} pick={null} />)
      .container.querySelector(".pin__lane")!;

  it("leaves a line chart's callout to its slider, which already says it", () => {
    expect(lane({ texts: ["Dec 9: 50 mg."], see: true })).not.toHaveAttribute("aria-live");
  });

  it("still speaks a bar chart's callout, which nothing else does", () => {
    expect(lane({ texts: ["Left stomach: 2 shots."], chart: () => null })).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });
});

describe("PinLane — room for the hint", () => {
  it.each([
    ["line", undefined],
    ["bar", () => null],
  ])("a %s chart's lane is never shorter than its hint", (_, chart) => {
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.hint === "A long hint" ? 90 : 20;
      },
    });
    try {
      const { container } = render(
        <PinLane W={300} hint="A long hint" testId="t" reserve={{ texts: ["x"], chart }} pick={null} />,
      );
      expect(parseFloat(container.querySelector<HTMLElement>(".pin__lane")!.style.height)).toBeGreaterThanOrEqual(90);
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", height);
    }
  });
});

describe("PinLane — a callout open while its lane changes height", () => {
  // Turning the phone unwraps a long callout, so the lane shrinks. Placed for
  // the old height, the callout hung over the boxes under it.
  it("places it again for the new height", () => {
    const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
    let textH = 60;
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => textH });
    const laneH = () => parseFloat(document.querySelector<HTMLElement>(".pin__lane")!.style.height || "0");
    try {
      const at = (W: number) => (
        <PinLane
          W={W}
          hint="Hint"
          testId="t"
          reserve={{ texts: ["Left stomach: 2 shots."], chart: () => null }}
          pick={{
            cx: 0,
            text: "Left stomach: 2 shots.",
            // Just above whatever the lane ends at now.
            rest: (_left, _w, h) => ({ top: laneH() - h - 10, height: h }),
          }}
        />
      );
      const { container, rerender } = render(at(300));
      const top = () => container.querySelector<HTMLElement>(".pin")!.style.top;
      expect(top()).toBe("4px");
      textH = 32;
      rerender(at(600));
      expect(laneH()).toBe(46);
      expect(top()).toBe("4px");
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", offset);
    }
  });
});
