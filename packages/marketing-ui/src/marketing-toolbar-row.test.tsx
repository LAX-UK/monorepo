import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarketingToolbarRow } from "./marketing-toolbar-row.js";

afterEach(cleanup);

describe("MarketingToolbarRow", () => {
  it("lets the controls wrap below lg so none runs off a phone screen", () => {
    render(
      <MarketingToolbarRow
        countLabel="24 lots"
        mobileFilterTrigger={<button type="button">Filters</button>}
        sort={<button type="button">Sort</button>}
        trailing={<button type="button">View</button>}
      />,
    );
    const controls = screen.getByTestId("toolbar-controls");
    expect(controls).toHaveClass(
      "min-w-0",
      "flex-wrap",
      "justify-end",
      "lg:flex-nowrap",
      "lg:shrink-0",
    );
    expect(controls).not.toHaveClass("shrink-0");
    expect(controls).toContainElement(screen.getByRole("button", { name: "View" }));
  });
});
