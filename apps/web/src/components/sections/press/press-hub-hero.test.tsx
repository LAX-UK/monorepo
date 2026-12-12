/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PressHubHero } from "./press-hub-hero";

afterEach(cleanup);

describe("PressHubHero", () => {
  it("is the shared plain title with the press desk's contacts and section links", () => {
    const { container } = render(<PressHubHero lastUpdated={new Date("2026-11-20T12:00:00Z")} />);
    expect(container.querySelector("header")?.getAttribute("data-variant")).toBe("plain");
    expect(screen.getByRole("heading", { level: 1, name: "Press centre" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "pr@lax.bid" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "RSS feed" })).toBeInTheDocument();
    const sections = screen.getByRole("navigation", { name: "Press page sections" });
    expect(sections.querySelectorAll("a")).toHaveLength(3);
    expect(
      screen.getByText(/Last updated 20 Nov 2026|Last updated 20 November 2026/),
    ).toBeInTheDocument();
  });

  it("leaves out the date when the archive has none", () => {
    render(<PressHubHero lastUpdated={null} />);
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });
});
