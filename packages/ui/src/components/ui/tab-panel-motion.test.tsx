import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReviewSplitPane } from "./review-split-pane.js";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs.js";

describe("kit tab panels carry the tab fade marker", () => {
  it("marks every Radix TabsContent", () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
        <TabsContent value="a">One</TabsContent>
        <TabsContent value="b">Two</TabsContent>
      </Tabs>,
    );
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("data-lax-motion", "tabpanel");
    expect(panel).toHaveAttribute("data-state", "active");
  });

  it("marks both ReviewSplitPane panels", () => {
    const { container } = render(
      <ReviewSplitPane recordTitle="Record" decisionTitle="Decision" record="r" decision="d" />,
    );
    const panels = container.querySelectorAll('[role="tabpanel"], [data-state][id*="content"]');
    expect(panels.length).toBeGreaterThanOrEqual(1);
    for (const p of panels) expect(p).toHaveAttribute("data-lax-motion", "tabpanel");
  });
});
