import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardEyebrow } from "./dashboard-eyebrow.js";

const WED = new Date("2026-12-09T10:00:00Z");

describe("DashboardEyebrow", () => {
  it("shows the London day as a paragraph, not a heading", () => {
    render(<DashboardEyebrow date={WED} />);
    const line = screen.getByText("Wednesday 9 December");
    expect(line.tagName).toBe("P");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("uses the London day, not the viewer's, at 23:30 UTC in summer", () => {
    render(<DashboardEyebrow date={new Date("2026-07-15T23:30:00Z")} />);
    expect(screen.getByText("Thursday 16 July")).toBeTruthy();
  });

  it("is quiet Outfit: 12/16 staff, 13/16 client, muted, tracked", () => {
    render(<DashboardEyebrow date={WED} />);
    const { className } = screen.getByText("Wednesday 9 December");
    for (const token of [
      "font-lax",
      "text-lax-12",
      "leading-4",
      "font-medium",
      "tracking-[0.02em]",
      "text-lax-muted",
      "in-data-[lax-density=client]:text-lax-13",
      "in-data-[lax-density=client]:leading-4",
    ]) {
      expect(className).toContain(token);
    }
    expect(className).not.toMatch(/uppercase|capitalize/);
  });

  it("renders the same markup on the server and the client, with no time of day", () => {
    const server = renderToStaticMarkup(<DashboardEyebrow date={WED} />);
    const { container } = render(<DashboardEyebrow date={WED} />);
    expect(container.innerHTML).toBe(server);
    expect(server).not.toMatch(/\d:\d\d/);
  });

  it("accepts a class name for placement", () => {
    render(<DashboardEyebrow date={WED} className="mb-1" />);
    expect(screen.getByText("Wednesday 9 December").className).toContain("mb-1");
  });
});
