import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LotSaleUnavailable } from "./lot-sale-unavailable";

afterEach(cleanup);

describe("LotSaleUnavailable", () => {
  it("says the sale did not load and offers a retry and the sale", () => {
    render(<LotSaleUnavailable saleId="sale-1" />);
    expect(screen.getByRole("heading", { name: "We couldn't load this sale" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "View the sale" });
    expect(link.getAttribute("href")).toContain("sale-1");
  });

  it("reloads the page when Try again is pressed", () => {
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, reload },
    });
    try {
      render(<LotSaleUnavailable saleId="sale-1" />);
      screen.getByRole("button", { name: "Try again" }).click();
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });
});
