import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TaskNotFound from "./(task)/not-found";
import RootNotFound from "./not-found";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("Bid root 404 (IDS-33, CSW-45)", () => {
  it("is the family not-found page in its own main landmark, with search first", () => {
    render(<RootNotFound />);
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(
      within(main).getByRole("heading", { level: 1, name: "We can’t find that page" }),
    ).toBeTruthy();
    expect(
      within(main).getByRole("form", { name: "Search by artist, title or sale" }),
    ).toBeTruthy();
    expect(screen.queryByText("This lot has left the saleroom")).toBeNull();
    expect(screen.queryByText("Back to gallery")).toBeNull();
    expect(screen.queryByText("404")).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(<RootNotFound />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("Bid task 404 (IDS-33, CSW-45)", () => {
  it("says it can’t find the page, not that a sign-in link is invalid, and offers Sign in first", () => {
    render(<TaskNotFound />);
    const main = screen.getByRole("main");
    expect(
      within(main).getByRole("heading", { level: 1, name: "We can’t find that page" }),
    ).toBeTruthy();
    expect(screen.queryByText(/sign-in link isn't valid/)).toBeNull();
    const links = within(main).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Sign in", "/login"],
      ["Go to the LAX Bid home page", "/"],
    ]);
  });

  it("has no axe violations", async () => {
    const { container } = render(<TaskNotFound />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
