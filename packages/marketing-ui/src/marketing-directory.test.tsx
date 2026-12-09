import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingDirectory } from "./marketing-directory.js";

const HEADER_CLEARANCE = "pt-[var(--header-height)]";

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

  it("does not stack a second top gap under the title band on phones", () => {
    const { container } = render(
      <MarketingDirectory header={<h1>Artists</h1>}>
        <p>Results</p>
      </MarketingDirectory>,
    );
    expect(container.querySelector(".pt-0")).not.toBeNull();
  });
});
