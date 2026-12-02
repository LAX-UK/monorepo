import { buildLotViewing } from "@/lib/lot-page/lot-details";
import type { Sale } from "@auction/types";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotDetails } from "./lot-details";

const SALE: Sale = {
  id: "sale-1",
  title: "Winter sale",
  description: null,
  coverImages: [],
  categoryId: null,
  deliveryMode: "onsite",
  allowOnlineBidsBeforeGoLive: false,
  streamUrl: null,
  heroPresentation: "cover",
  heroVideoUrl: null,
  locationName: "The Saleroom",
  locationAddress: "12 King Street\nLondon",
  locationMapUrl: null,
  locationAddressLine1: null,
  locationAddressLine2: null,
  locationCity: null,
  locationCounty: null,
  locationPostcode: null,
  locationCountry: null,
  status: "scheduled",
  startTime: new Date("2026-12-12T14:00:00Z"),
  endTime: new Date("2026-12-12T20:00:00Z"),
  previewStartTime: null,
  timeZone: "Europe/London",
  buyerPremiumRate: "0.25",
  buyerPremiumTiers: null,
  terms: null,
  createdBy: "admin-1",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const DETAILS = { about: ["A coastal study."], facts: [] };
const TERMS =
  "Storage is free for 14 days after your payment clears. After that it is £3 a day for each work, or £6 for works over 150 cm on any side, plus VAT where it applies.";

describe("LotDetails: Collection and storage", () => {
  it("shows the terms in the place's own words, with the storage policy link", () => {
    render(<LotDetails details={DETAILS} premiumTerms="25%" storageTerms={TERMS} />);
    const section = screen.getByRole("complementary", { name: "Collection and storage" });
    expect(section).toHaveTextContent(TERMS);
    expect(screen.getByRole("link", { name: "Storage policy" })).toHaveAttribute(
      "href",
      "/shipping#storage",
    );
  });

  it("sits beside the buying note, not instead of it", () => {
    render(<LotDetails details={DETAILS} premiumTerms="25%" storageTerms={TERMS} />);
    expect(screen.getByRole("heading", { name: "Buying this work" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Collection and storage" })).toBeInTheDocument();
  });

  it("is left out when the place has set no terms", () => {
    render(<LotDetails details={DETAILS} premiumTerms="25%" storageTerms={null} />);
    expect(screen.queryByText("Collection and storage")).toBeNull();
  });

  it("shows the section alone for a lot with no premium note", () => {
    render(
      <LotDetails details={{ about: [], facts: [] }} premiumTerms={null} storageTerms={TERMS} />,
    );
    expect(screen.getByText(TERMS)).toBeInTheDocument();
    expect(screen.queryByText("Buying this work")).toBeNull();
  });
});

describe("LotDetails: Viewing and the saleroom", () => {
  const now = new Date("2026-12-02T10:00:00Z");
  const withViewing = (sale: Sale) => {
    const viewing = buildLotViewing(sale, "Coastal study", now);
    return viewing ? { ...DETAILS, viewing } : DETAILS;
  };

  it("shows the dates, the venue and the three actions before the sale", () => {
    render(<LotDetails details={withViewing(SALE)} premiumTerms="25%" storageTerms={null} />);
    const card = screen.getByRole("complementary", { name: "Viewing and the saleroom" });
    expect(card).toHaveTextContent("Sale Sat 12 Dec, 14:00 GMT.");
    expect(card).toHaveTextContent("The Saleroom");
    expect(screen.getByRole("button", { name: "Add to calendar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Directions/ })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps"),
    );
    expect(screen.getByRole("link", { name: "Request a viewing" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^mailto:/),
    );
    expect(screen.getByRole("heading", { name: "Buying this work" })).toBeInTheDocument();
  });

  it("comes before the buying note and prints the venue on one line", () => {
    render(<LotDetails details={withViewing(SALE)} premiumTerms="25%" storageTerms={null} />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Viewing and the saleroom")).toBeLessThan(
      headings.indexOf("Buying this work"),
    );
    expect(screen.getByText("The Saleroom, 12 King Street, London")).toBeInTheDocument();
  });

  it("is hidden after the sale", () => {
    render(
      <LotDetails
        details={withViewing({ ...SALE, status: "ended" })}
        premiumTerms="25%"
        storageTerms={null}
      />,
    );
    expect(screen.queryByText("Viewing and the saleroom")).toBeNull();
  });

  it("is hidden with no venue", () => {
    render(
      <LotDetails
        details={withViewing({ ...SALE, locationName: null, locationAddress: null })}
        premiumTerms="25%"
        storageTerms={null}
      />,
    );
    expect(screen.queryByText("Viewing and the saleroom")).toBeNull();
  });
});
