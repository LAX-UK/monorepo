import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LotSaleUnavailable } from "./lot-sale-unavailable";

afterEach(cleanup);

describe("LotSaleUnavailable", () => {
  it("says the sale did not load and offers a retry and the sale", () => {
    render(<LotSaleUnavailable saleId="sale-1" saleTitle="Summer Sale" />);
    expect(screen.getByRole("heading", { name: "We couldn't load this sale" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "View the sale" });
    expect(link.getAttribute("href")).toContain("sale-1");
  });

  it("falls back to the sales list when the lot has no sale id", () => {
    render(<LotSaleUnavailable />);
    expect(screen.getByRole("link", { name: "View the sale" }).getAttribute("href")).toBe("/sales");
  });
});
