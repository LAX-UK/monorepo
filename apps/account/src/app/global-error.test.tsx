// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (e: unknown) => captureException(e) }));
vi.mock("./fonts", () => ({
  montserrat: { variable: "font-m" },
  outfit: { variable: "font-o" },
}));

const { default: AccountGlobalError } = await import("./global-error");

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

/** The page is a whole document, so it renders into the document, as Next renders it. */
function renderPage(reset = vi.fn()) {
  const error = Object.assign(new Error("boom"), { digest: "abc" });
  render(<AccountGlobalError error={error} reset={reset} />, {
    container: document as unknown as HTMLElement,
  });
  return { error, reset };
}

describe("Account global error", () => {
  beforeEach(() => captureException.mockClear());
  afterEach(cleanup);

  it("reports the error once", () => {
    const { error } = renderPage();
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("names lax account in British English, with the app's fonts on <html>", () => {
    renderPage();
    expect(document.documentElement.getAttribute("lang")).toBe("en-GB");
    expect(document.documentElement.className).toContain("font-m font-o");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Something went wrong");
    expect(screen.getByText(/We couldn’t load lax account\./)).toBeTruthy();
  });

  it("keeps a plain main landmark and offers a way home", () => {
    renderPage();
    expect(screen.getByRole("main").getAttribute("role")).toBeNull();
    const home = screen.getByRole("link", { name: "Go to the lax account home page" });
    expect(home.getAttribute("href")).toBe("/");
  });

  it("retries with Next's reset", () => {
    const { reset } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("has no axe violations", async () => {
    renderPage();
    expect(await axeViolations(document.documentElement)).toEqual([]);
  });
});
