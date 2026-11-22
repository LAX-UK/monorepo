// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException }));
vi.mock("next/navigation", () => ({ usePathname: () => "/orders" }));
vi.mock("./fonts", () => ({ montserrat: { variable: "m" }, outfit: { variable: "o" } }));
vi.mock("./globals.css", () => ({}));

import RootError from "./error";
import GlobalError from "./global-error";

const pages = [
  ["app/error.tsx", RootError],
  ["app/global-error.tsx", GlobalError],
] as const;

describe.each(pages)("%s", (_name, Page) => {
  beforeEach(() => captureException.mockClear());

  it("names the failure, retries, and offers sign-in back to the same page", () => {
    const error = new Error("Admin session unavailable (network)");
    const reset = vi.fn();
    render(<Page error={error} reset={reset} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "LAX Admin could not load" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      "/api/auth/login?returnTo=%2Forders",
    );
    expect(captureException).toHaveBeenCalledWith(error);
  });
});
