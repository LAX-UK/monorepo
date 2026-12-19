import { SaleroomOverviewTerms } from "@/components/sections/saleroom/saleroom-overview-terms";
import type { SaleOverviewVM } from "@/components/sections/saleroom/view-models";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const overview = (terms: string | null) => ({ terms }) as unknown as SaleOverviewVM;

describe("SaleroomOverviewTerms", () => {
  it("renders nothing without terms", () => {
    const { container } = render(<SaleroomOverviewTerms overview={overview(null)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the terms in the page behind a closed 'Terms & conditions' summary", () => {
    render(<SaleroomOverviewTerms overview={overview("Buyer's premium applies.")} />);
    const summary = screen.getByText("Terms & conditions").closest("summary") as HTMLElement;
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("Buyer's premium applies.")).toBeInTheDocument();
    fireEvent.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
  });
});
