import { render, screen } from "@testing-library/react";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardEyebrow, DashboardEyebrowSkeleton } from "./dashboard-eyebrow.js";

const WED = new Date("2026-12-09T10:00:00Z");

describe("DashboardEyebrow", () => {
  it("shows the London day as a paragraph, not a heading", () => {
    render(<DashboardEyebrow date={WED} />);
    const line = screen.getByText("Wednesday 9 December").closest("p");
    expect(line?.tagName).toBe("P");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("uses the London day, not the viewer's, at 23:30 UTC in summer", () => {
    render(<DashboardEyebrow date={new Date("2026-07-15T23:30:00Z")} />);
    expect(screen.getByText("Thursday 16 July")).toBeTruthy();
  });

  it("is quiet Outfit: 12/16 staff, 13/16 client, muted, tracked", () => {
    render(<DashboardEyebrow date={WED} />);
    const className = screen.getByText("Wednesday 9 December").closest("p")?.className ?? "";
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

  it("hydrates the server markup without a recoverable error, and has no time of day", async () => {
    const html = renderToString(<DashboardEyebrow date={WED} />);
    expect(html).not.toMatch(/\d:\d\d/);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <DashboardEyebrow date={WED} />, {
        onRecoverableError: (error) => errors.push(error),
      });
    });
    expect(errors).toEqual([]);
    expect(container.textContent).toBe("Wednesday 9 December");
    container.remove();
  });

  it("marks the London day machine-readably", () => {
    render(<DashboardEyebrow date={new Date("2026-07-15T23:30:00Z")} />);
    const time = screen.getByText("Thursday 16 July");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("datetime")).toBe("2026-07-16");
  });

  it("accepts a class name for placement", () => {
    render(<DashboardEyebrow date={WED} className="mb-1" />);
    expect(screen.getByText("Wednesday 9 December").closest("p")?.className).toContain("mb-1");
  });
});

describe("DashboardEyebrowSkeleton", () => {
  it("holds the date's place without drawing a date or being announced", () => {
    const { container } = render(<DashboardEyebrowSkeleton />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("time")).toBeNull();
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
