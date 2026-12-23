// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();

vi.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown) => captureException(error),
}));
vi.mock("@/components/shell/account-frame", () => ({
  AccountFrame: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

import ErrorPage from "./error";

afterEach(() => {
  cleanup();
  captureException.mockClear();
});

describe("Account error page", () => {
  it("is the kit's error state with the page's one h1 and a way back to the account", () => {
    render(<ErrorPage error={new Error("boom")} reset={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to my account" }).getAttribute("href")).toBe(
      "/account",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports the error to Sentry once", () => {
    const error = new Error("boom");
    render(<ErrorPage error={error} reset={() => {}} />);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("tries again through reset", () => {
    const reset = vi.fn();
    render(<ErrorPage error={new Error("boom")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
