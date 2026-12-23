import type {
  LotRailCardVM,
  LotRelatedRailVM,
} from "@/components/sections/artwork/artwork-view-models";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { withRailServerNodes } from "./rail-server-nodes";

const card = {
  id: "lot-a",
  href: "/lot/test/lot-a",
  imageUrl: "https://example.com/a.jpg",
  imageAlt: "Lot A",
  lotNumber: 2,
  title: "Related Lot A",
  artistName: "Artist One",
  estimateLine: null,
  saleId: "sale-1",
  sellerId: "seller-1",
} as LotRailCardVM;

const rail = (mode: LotRelatedRailVM["mode"], cards: LotRailCardVM[]): LotRelatedRailVM => ({
  mode,
  heading: "Heading",
  viewAuctionHref: null,
  cards,
  premiumSale: null,
});

describe("withRailServerNodes", () => {
  it("builds a one-line sale name for a seller rail's card", () => {
    const out = withRailServerNodes(rail("seller", [{ ...card, saleTitle: "Winter Sale" }]));
    render(<div>{out.cards[0]?.saleName}</div>);

    const name = screen.getByTestId("rail-sale-name");
    expect(name).toHaveTextContent("Winter Sale");
    expect(name).toHaveAttribute("title", "Winter Sale");
    expect(name).toHaveClass("truncate");
  });

  it.each(["sale", "ending"] as const)("builds no sale name on a %s rail's cards", (mode) => {
    const out = withRailServerNodes(rail(mode, [card]));

    expect(out.cards[0]?.saleName).toBeUndefined();
  });

  it("heads a sale rail 'More from' over the sale's name", () => {
    const out = withRailServerNodes({ ...rail("sale", [card]), heading: "More from Autumn Sale" });
    render(<div>{out.headingNode}</div>);

    expect(screen.getByText("More from")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Autumn Sale" })).toBeInTheDocument();
  });

  it.each([
    ["ending", "Ending soon"],
    ["seller", "More from this seller"],
  ] as const)("heads a %s rail with one heading, with no 'More from' line", (mode, heading) => {
    const out = withRailServerNodes({ ...rail(mode, [card]), heading });
    render(<div>{out.headingNode}</div>);

    expect(screen.getByRole("heading", { level: 2, name: heading })).toBeInTheDocument();
    expect(screen.queryByText("More from")).not.toBeInTheDocument();
  });
});
