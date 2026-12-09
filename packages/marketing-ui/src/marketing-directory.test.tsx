import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingDirectory } from "./marketing-directory.js";

const HEADER_CLEARANCE = "pt-[var(--header-height)]";

/** The wrapper around the filter grid and results, below the title band. */
function contentWrapper() {
  const wrapper = screen.getByText("Results").closest("div[class*='py-8']");
  if (!wrapper) throw new Error("content wrapper not found");
  return wrapper;
}

describe("MarketingDirectory", () => {
  it("clears the site header itself when it is the page's main landmark", () => {
    const { container } = render(
      <MarketingDirectory as="main" header={<h1>Artists</h1>}>
        <p>Results</p>
      </MarketingDirectory>,
    );
    expect(container.firstElementChild?.className).toContain(HEADER_CLEARANCE);
  });

  it("adds no header clearance inside a layout that already provides it", () => {
    const { container } = render(
      <MarketingDirectory header={<h1>Artists</h1>}>
        <p>Results</p>
      </MarketingDirectory>,
    );
    expect(container.firstElementChild?.className).not.toContain(HEADER_CLEARANCE);
  });

  it("keeps the standard content spacing by default", () => {
    render(
      <MarketingDirectory header={<h1>Artists</h1>}>
        <p>Results</p>
      </MarketingDirectory>,
    );
    const { className } = contentWrapper();
    expect(className).toContain("py-8 sm:py-10 lg:py-12");
    expect(className).not.toContain("pt-0");
  });

  it("drops the top gap on phones only when asked to", () => {
    render(
      <MarketingDirectory header={<h1>Artists</h1>} compactTopOnPhones>
        <p>Results</p>
      </MarketingDirectory>,
    );
    const { className } = contentWrapper();
    expect(className).toContain("pt-0");
    expect(className).toContain("sm:pt-10");
    expect(className).toContain("lg:pt-12");
  });
});
