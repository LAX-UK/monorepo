import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingUnderlineTabsPanel } from "./marketing-underline-tabs-panel.js";

describe("MarketingUnderlineTabsPanel", () => {
  it("marks the panel for the tab fade", () => {
    render(
      <MarketingUnderlineTabsPanel
        ariaLabel="Details"
        items={[
          { id: "a", label: "A", content: <p>One</p> },
          { id: "b", label: "B", content: <p>Two</p> },
        ]}
      />,
    );
    expect(screen.getByRole("tabpanel")).toHaveAttribute("data-lax-motion", "tabpanel");
  });
});
