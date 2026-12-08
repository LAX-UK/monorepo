// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { captureException, setTag } = vi.hoisted(() => ({
  captureException: vi.fn(),
  setTag: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({
  captureException,
  withScope: (run: (scope: { setTag: typeof setTag }) => void) => run({ setTag }),
}));

import StaffError from "./(staff)/error";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("(staff)/error.tsx", () => {
  it("uses the kit: Back to overview, Try again last, reported once", () => {
    const error = new Error("boom");
    const reset = vi.fn();
    const { rerender } = render(<StaffError error={error} reset={reset} />);
    rerender(<StaffError error={error} reset={reset} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "This page could not load" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to overview" }).getAttribute("href")).toBe(
      "/overview",
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Try again"]);
    fireEvent.click(buttons[0] as HTMLElement);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error);
    expect(document.body.textContent).not.toContain("Retry");
  });

  it("tags the report with the Next.js digest when there is one", () => {
    const error = Object.assign(new Error("boom"), { digest: "abc123" });
    render(<StaffError error={error} reset={vi.fn()} />);
    expect(setTag).toHaveBeenCalledWith("next.digest", "abc123");
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("sets no digest tag when the error has none", () => {
    render(<StaffError error={new Error("boom")} reset={vi.fn()} />);
    expect(setTag).not.toHaveBeenCalled();
  });
});
