import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListCard } from "./index.js";

describe("ListCard", () => {
  it("is a list whose rows are list items", () => {
    render(
      <ListCard>
        <li>Password</li>
        <li>Email</li>
      </ListCard>,
    );
    const list = screen.getByRole("list");
    expect(list.tagName).toBe("UL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("draws the hairline card and divides its rows", () => {
    render(
      <ListCard>
        <li>Password</li>
      </ListCard>,
    );
    const { className } = screen.getByRole("list");
    for (const c of [
      "rounded-lax-card",
      "border-border-hairline",
      "bg-surface",
      "divide-y",
      "divide-border-hairline",
      "overflow-hidden",
    ]) {
      expect(className).toContain(c);
    }
  });

  it("adds the caller's class", () => {
    render(
      <ListCard className="mt-4">
        <li>Password</li>
      </ListCard>,
    );
    expect(screen.getByRole("list").className).toContain("mt-4");
  });

  it("renders an empty list when it has no rows", () => {
    render(<ListCard>{null}</ListCard>);
    expect(screen.getByRole("list")).toBeEmptyDOMElement();
  });
});
