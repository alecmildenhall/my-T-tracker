import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppUpdates } from "../useAppUpdates";

// Ready at once: the handover itself is covered in appUpdate.test.ts, and the
// real reload in scripts/smoke-pwa.mjs.
vi.mock("../../utils/appUpdate", () => ({
  keepUpToDate: vi.fn(),
  updateNow: async (_container: unknown, reload: () => void) => reload(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {}); // jsdom can't reload
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const press = async (mayReload: boolean) => {
  const beforeReload = vi.fn();
  const { result } = renderHook(() =>
    useAppUpdates({ mayReload: () => mayReload, beforeReload }),
  );
  await act(async () => result.current.update());
  await act(() => vi.advanceTimersByTimeAsync(100));
  return { result, beforeReload };
};

describe("pressing Update now", () => {
  it("reloads, and says it is working until the page goes", async () => {
    const { result, beforeReload } = await press(true);
    expect(beforeReload).toHaveBeenCalledTimes(1);
    expect(result.current.updating).toBe(true);
  });

  it("can be pressed again if the browser drops the reload", async () => {
    const { result } = await press(true);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(result.current.updating).toBe(false);
  });

  it("can be pressed again after being held off", async () => {
    const { result, beforeReload } = await press(false);
    expect(beforeReload).not.toHaveBeenCalled();
    expect(result.current.updating).toBe(false);
  });
});
