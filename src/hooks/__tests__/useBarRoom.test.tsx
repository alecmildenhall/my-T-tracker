// src/hooks/__tests__/useBarRoom.test.tsx
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBarRoom } from "../useBarRoom";

let heights: Record<string, number>;
let resized: (() => void)[];
const stopped = vi.fn();

beforeEach(() => {
  heights = { top: 64, bottom: 72 };
  resized = [];
  stopped.mockClear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(changed: () => void) {
        resized.push(changed);
      }
      observe() {}
      disconnect = stopped;
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return heights[this.className.split("--")[1]] ?? 0;
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const Sheet = ({ save = true }) => {
  const ref = useBarRoom<HTMLDivElement>();
  return (
    <div ref={ref} data-testid="sheet">
      <div className="shot-form__bar shot-form__bar--top" />
      {save && <div className="shot-form__bar shot-form__bar--bottom" />}
    </div>
  );
};

describe("useBarRoom", () => {
  it("says how tall each bar is, so what scrolls under them can be kept clear", () => {
    const { style } = render(<Sheet />).getByTestId("sheet");
    expect(style.getPropertyValue("--bar-top")).toBe("64px");
    expect(style.getPropertyValue("--bar-bottom")).toBe("72px");
  });

  it("keeps up when a bar grows, as when a save fails", () => {
    const { style } = render(<Sheet />).getByTestId("sheet");
    heights.bottom = 210;
    act(() => resized.forEach((changed) => changed()));
    expect(style.getPropertyValue("--bar-bottom")).toBe("210px");
  });

  it("leaves out the space below Save, which changes with the keyboard", () => {
    const { container, getByTestId } = render(<Sheet />);
    const save = container.querySelector<HTMLElement>(".shot-form__bar--bottom")!;
    save.style.paddingBottom = "34px";
    act(() => resized.forEach((changed) => changed()));
    expect(getByTestId("sheet").style.getPropertyValue("--bar-bottom")).toBe("38px");
  });

  it("leaves no room for a bar that isn't there", () => {
    const { style } = render(<Sheet save={false} />).getByTestId("sheet");
    expect(style.getPropertyValue("--bar-bottom")).toBe("0px");
  });

  it("stops watching when the sheet closes", () => {
    render(<Sheet />).unmount();
    expect(stopped).toHaveBeenCalled();
  });

  it("still measures once in a browser that can't watch sizes", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { style } = render(<Sheet />).getByTestId("sheet");
    expect(style.getPropertyValue("--bar-top")).toBe("64px");
  });
});
