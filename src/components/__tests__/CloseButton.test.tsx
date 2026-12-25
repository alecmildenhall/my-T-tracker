// The ✕ on every full-screen sheet. Its colors are checked in
// src/__tests__/themeTokens.test.ts, and its size on a real screen in
// scripts/smoke-typing.mjs.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CloseButton } from "../CloseButton";

describe("CloseButton", () => {
  it("is called Close, and closes", () => {
    const onClick = vi.fn();
    render(<CloseButton onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("never submits the form it sits in", () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <CloseButton onClick={() => {}} />
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("draws the X, rather than typing one each phone's font draws its own way", () => {
    render(<CloseButton onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveTextContent(/^$/);
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
