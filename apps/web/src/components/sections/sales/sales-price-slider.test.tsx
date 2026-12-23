import { SalesPriceSlider } from "@/components/sections/sales/sales-price-slider";
import type { CalendarSalesUrlState } from "@/lib/marketing/sales-calendar-params";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("SalesPriceSlider", () => {
  it("labels the chosen range as money, symbol first, with an en dash (CSW-102)", () => {
    const state = { minPrice: 500, maxPrice: 5000 } as CalendarSalesUrlState;
    render(<SalesPriceSlider state={state} />);

    expect(screen.getByText("£500 – £5,000")).toBeInTheDocument();
    expect(screen.queryByText(/\d£/)).not.toBeInTheDocument();
  });

  it("shows the full range when no price is chosen", () => {
    render(<SalesPriceSlider state={{} as CalendarSalesUrlState} />);
    expect(screen.getByText("£0 – £50,000")).toBeInTheDocument();
  });
});
