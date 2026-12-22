import { describe, expect, it, vi } from "vitest";
import { askToKeepData } from "../keepData";

describe("askToKeepData", () => {
  it("asks the browser to keep the data", async () => {
    const persist = vi.fn(async () => true);
    await askToKeepData({ persisted: async () => false, persist });
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("does not ask again once the browser is already keeping it", async () => {
    const persist = vi.fn(async () => true);
    await askToKeepData({ persisted: async () => true, persist });
    expect(persist).not.toHaveBeenCalled();
  });

  it("does nothing where the browser has no such thing, or refuses", async () => {
    await expect(askToKeepData(undefined)).resolves.toBeUndefined();
    await expect(askToKeepData({})).resolves.toBeUndefined();
    await expect(
      askToKeepData({
        persisted: async () => false,
        persist: () => Promise.reject(new Error("no")),
      }),
    ).resolves.toBeUndefined();
  });
});
