// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();

vi.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown) => captureException(error),
}));

import ShopRootError from "./error";

afterEach(() => {
  cleanup();
  captureException.mockClear();
});

describe("Shop error page", () => {
  it("is the kit's error state with one h1 and a way home", () => {
    render(<ShopRootError error={new Error("boom")} reset={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Go to the lax shop home page" }).getAttribute("href"),
    ).toBe("/");
    expect(document.body.textContent).not.toContain("Return home");
  });

  it("reports the error to Sentry once", () => {
    const error = new Error("boom");
    render(<ShopRootError error={error} reset={() => {}} />);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("tries again through reset", () => {
    const reset = vi.fn();
    render(<ShopRootError error={new Error("boom")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
