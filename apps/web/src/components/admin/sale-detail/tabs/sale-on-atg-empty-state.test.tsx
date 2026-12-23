import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaleOnAtgEmptyState } from "./sale-on-atg-empty-state";

describe("SaleOnAtgEmptyState", () => {
  it("says why the tab is empty", () => {
    render(<SaleOnAtgEmptyState />);
    expect(
      screen.getByText("Bidders register and bid on lax auctions, so this sale has nothing here."),
    ).toBeInTheDocument();
  });
});
