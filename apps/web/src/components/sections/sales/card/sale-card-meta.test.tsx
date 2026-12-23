import { SaleCardMeta } from "@/components/sections/sales/card/sale-card-meta";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("SaleCardMeta", () => {
  it("draws the platform chip after the lot count and place, with the arrow decorative", () => {
    const { container } = render(
      <SaleCardMeta itemsLabel="151 lots" locationLabel="London" platformMarker="Bidding on ATG" />,
    );
    const chip = screen.getByText("Bidding on ATG");
    expect(chip.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const items = screen.getByText("151 lots");
    expect(items.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.textContent).toContain("London");
  });

  it("draws the chip alone when there is nothing else to say", () => {
    render(<SaleCardMeta platformMarker="Bidding on ATG" />);
    expect(screen.getByText("Bidding on ATG")).toBeInTheDocument();
  });

  it("draws nothing for a sale LAX runs with no count or place", () => {
    const { container } = render(<SaleCardMeta />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws no chip for a sale LAX runs", () => {
    render(<SaleCardMeta itemsLabel="48 lots" />);
    expect(screen.queryByText(/Bidding on/)).not.toBeInTheDocument();
  });
});
