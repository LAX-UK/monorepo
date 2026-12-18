import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReviewSplitPane } from "./review-split-pane.js";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs.js";

describe("kit tab panels are matched by the attributes Radix renders", () => {
  it("renders role, state and orientation on a Radix TabsContent, with no marker", () => {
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
    expect(panel).not.toHaveAttribute("data-lax-motion");
    expect(panel).toHaveAttribute("data-state", "active");
    expect(panel).toHaveAttribute("data-orientation");
  });

  it("needs no marker on the ReviewSplitPane panels", () => {
    const { container } = render(
      <ReviewSplitPane recordTitle="Record" decisionTitle="Decision" record="r" decision="d" />,
    );
    const panels = container.querySelectorAll('[role="tabpanel"]');
    expect(panels.length).toBeGreaterThanOrEqual(1);
    for (const p of panels) {
      expect(p).not.toHaveAttribute("data-lax-motion");
      expect(p).toHaveAttribute("data-orientation");
    }
  });
});
