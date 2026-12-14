// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { captureException, refresh } = vi.hoisted(() => ({
  captureException: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({ captureException }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/orders",
  useRouter: () => ({ refresh }),
}));
// next/font only runs under the Next compiler; the stylesheet is a no-op import here.
vi.mock("./fonts", () => ({
  montserrat: { variable: "font-montserrat" },
  outfit: { variable: "font-outfit" },
}));
vi.mock("./globals.css", () => ({}));

import RootError from "./error";
import GlobalError from "./global-error";

const pages = [
  ["app/error.tsx", RootError],
  ["app/global-error.tsx", GlobalError],
] as const;

beforeEach(() => {
  captureException.mockClear();
  refresh.mockClear();
  window.history.replaceState(null, "", "/orders?status=open&page=2");
});

describe.each(pages)("%s", (_name, Page) => {
  it("names the failure, reports it, and offers sign-in back to the same page and filters", () => {
    const error = new Error("Admin session unavailable (network)");
    render(<Page error={error} reset={vi.fn()} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "lax admin could not load" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      `/api/auth/login?returnTo=${encodeURIComponent("/orders?status=open&page=2")}`,
    );
    expect(captureException).toHaveBeenCalledWith(error);
    expect(document.body.textContent).not.toContain("Admin session unavailable");
  });
});

describe("app/error.tsx Try again", () => {
  it("refetches from the server and then clears the boundary, so a server error can recover", () => {
    const order: string[] = [];
    refresh.mockImplementation(() => order.push("refresh"));
    const reset = vi.fn(() => order.push("reset"));
    render(<RootError error={new Error("down")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["refresh", "reset"]);
  });
});

describe("app/global-error.tsx", () => {
  const realLocation = window.location;
  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
  });

  it("Try again loads the page afresh, since the root layout itself failed", () => {
    const reload = vi.fn();
    render(<GlobalError error={new Error("down")} reset={vi.fn()} />);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...realLocation, reload },
    });

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("draws the same staff kit buttons as app/error.tsx, not raw controls", () => {
    const { unmount } = render(<RootError error={new Error("down")} reset={vi.fn()} />);
    const panelRetry = screen.getByRole("button", { name: "Try again" }).className;
    const panelSignIn = screen.getByRole("link", { name: "Sign in again" }).className;
    unmount();

    render(<GlobalError error={new Error("down")} reset={vi.fn()} />);
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry.getAttribute("type")).toBe("button");
    expect(retry.className).toBe(panelRetry);
    expect(screen.getByRole("link", { name: "Sign in again" }).className).toBe(panelSignIn);
  });
});
