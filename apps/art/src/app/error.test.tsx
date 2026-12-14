// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();

vi.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown) => captureException(error),
}));

import ArtRouteError from "./error";

afterEach(() => {
  cleanup();
  captureException.mockClear();
});

describe("lax art error page", () => {
  it("is the kit's error state with one h1 and a way home", () => {
    render(<ArtRouteError error={new Error("boom")} reset={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /^Go to the .* home page$/ }).getAttribute("href"),
    ).toBe("/");
  });

  it("reports the error to Sentry once", () => {
    const error = new Error("boom");
    render(<ArtRouteError error={error} reset={() => {}} />);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("tries again through reset", () => {
    const reset = vi.fn();
    render(<ArtRouteError error={new Error("boom")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
