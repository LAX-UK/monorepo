import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MAIN_ID, SkipLink } from "./skip-link.js";

describe("SkipLink", () => {
  it("says Skip to content and points at the main landmark id", () => {
    render(<SkipLink />);
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute(
      "href",
      `#${MAIN_ID}`,
    );
  });

  it("comes first in the tab order, ahead of the header and the content", () => {
    render(
      <>
        <SkipLink />
        <header>
          <a href="/">Home</a>
        </header>
        <main id={MAIN_ID} tabIndex={-1}>
          <button type="button">Bid</button>
        </main>
      </>,
    );
    const firstStop = document.querySelector("a[href], button, [tabindex]:not([tabindex='-1'])");
    expect(firstStop).toBe(screen.getByRole("link", { name: "Skip to content" }));
  });

  it("is parked above the viewport until it has focus, then drawn over the page", () => {
    render(<SkipLink />);
    const link = screen.getByRole("link", { name: "Skip to content" });
    expect(link).toHaveClass("fixed", "-translate-y-[200%]", "focus-visible:translate-y-0");
  });

  it("keeps a className from the caller", () => {
    render(<SkipLink className="top-8" />);
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveClass("top-8");
  });
});
