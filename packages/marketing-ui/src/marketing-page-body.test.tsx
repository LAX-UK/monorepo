import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingPageBody } from "./marketing-page-body";

describe("MarketingPageBody", () => {
  it("clips sideways overflow without making a scroll container", () => {
    render(<MarketingPageBody data-testid="body">content</MarketingPageBody>);
    const el = screen.getByTestId("body");
    expect(el.className).toContain("overflow-x-clip");
    expect(el.className).not.toMatch(/overflow-(x-)?(hidden|auto|scroll)/);
  });

  it("keeps the caller's classes", () => {
    render(
      <MarketingPageBody data-testid="body" className="flex min-h-screen">
        content
      </MarketingPageBody>,
    );
    expect(screen.getByTestId("body").className).toContain("flex min-h-screen");
  });
});
