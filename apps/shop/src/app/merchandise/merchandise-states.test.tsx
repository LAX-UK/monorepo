// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

import MerchandiseLoading from "./(index)/loading";
import MerchandiseError from "./error";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

afterEach(cleanup);

describe("merchandise error", () => {
  it("is the catalogue error state, with Try again and a way back to the shop", () => {
    const reset = vi.fn();
    render(<MerchandiseError error={new Error("boom")} reset={reset} />);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Merchandise isn’t available right now" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Go to the lax shop home page" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("has no axe violations", async () => {
    const { container } = render(<MerchandiseError error={new Error("boom")} reset={vi.fn()} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("merchandise loading", () => {
  it("is the shop's catalogue skeleton, not a bare heading and sentence", () => {
    const { container } = render(<MerchandiseLoading />);
    expect(screen.queryByText("Loading merchandise…")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Merchandise" })).toBeNull();
    expect(
      container.querySelector("[role='status'][aria-busy='true'][data-variant='grid']"),
    ).not.toBeNull();
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });
});
