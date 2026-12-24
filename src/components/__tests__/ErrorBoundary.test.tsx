import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";
import { keepScreen, keptScreen } from "../../utils/keepScreen";
import { reloadIntoNewest } from "../../utils/appUpdate";

vi.mock("../../utils/appUpdate", () => ({
  reloadIntoNewest: vi.fn(() => new Promise(() => {})),
}));

const Boom = () => {
  throw new Error("kaboom");
};

afterEach(() => vi.restoreAllMocks());

describe("ErrorBoundary", () => {
  it("renders children when nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>all good</p>
      </ErrorBoundary>
    );
    expect(screen.getByText("all good")).toBeInTheDocument();
  });

  it("shows a reassuring fallback (not a blank screen) when a child throws", () => {
    // React logs the error to console.error; silence it for a clean test run.
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByText(/your data is still saved/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });

  it("opens Home after a crash, not the tab that crashed", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    keepScreen({
      view: "history",
      segment: "trends",
      range: "6m",
      top: 0,
      focusTab: false,
    });
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(keptScreen()).toBeNull();
  });

  it("reloads into the newest version, once, and says it is working", () => {
    // A plain reload would serve the saved copy of the version that crashed.
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    const button = screen.getByRole("button", { name: "Reload" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(reloadIntoNewest).toHaveBeenCalledTimes(1);
    expect(button).toHaveTextContent("Reloading…");
  });
});
