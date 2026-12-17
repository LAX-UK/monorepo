import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingUnderlineTabsPanel } from "./marketing-underline-tabs-panel.js";

describe("MarketingUnderlineTabsPanel", () => {
  it("renders the Radix panel attributes the tab fade matches, with no marker", () => {
    render(
      <MarketingUnderlineTabsPanel
        ariaLabel="Details"
        items={[
          { id: "a", label: "A", content: <p>One</p> },
          { id: "b", label: "B", content: <p>Two</p> },
        ]}
      />,
    );
    const panel = screen.getByRole("tabpanel");
    expect(panel).not.toHaveAttribute("data-lax-motion");
    expect(panel).toHaveAttribute("data-orientation");
    expect(panel).toHaveAttribute("data-state", "active");
  });
});
