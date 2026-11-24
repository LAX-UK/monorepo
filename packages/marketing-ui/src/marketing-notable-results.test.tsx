import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingNotableResults } from "./marketing-notable-results.js";

function renderSection(count: number) {
  render(
    <MarketingNotableResults
      id="home-notable-results"
      heading="Notable results"
      subtitle="The highest prices at LAX Bid in the last 12 months"
      action={<a href="/results">All results</a>}
    >
      {Array.from({ length: count }, (_, i) => `Lot ${i + 1}`).map((label) => (
        <article key={label}>{label}</article>
      ))}
    </MarketingNotableResults>,
  );
}

describe("MarketingNotableResults", () => {
  it("names the section by its heading and shows the subtitle and the link to all results", () => {
    renderSection(4);
    const section = screen.getByRole("region", { name: "Notable results" });
    expect(within(section).getByRole("heading", { level: 2 }).id).toBe(
      "home-notable-results-heading",
    );
    expect(
      within(section).getByText("The highest prices at LAX Bid in the last 12 months"),
    ).toBeTruthy();
    expect(within(section).getByRole("link", { name: "All results" }).getAttribute("href")).toBe(
      "/results",
    );
  });

  it("lists every card it is given, one list item each", () => {
    renderSection(8);
    const list = screen.getByRole("list", { name: "Notable results" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(8);
  });
});
