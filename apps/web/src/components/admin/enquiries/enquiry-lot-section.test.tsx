import type { EnquiryLot } from "@/lib/data/http/admin-enquiries.schema";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotSection } from "./enquiry-lot-section";
import { lotEnquiry } from "./enquiry.fixture";

const base = lotEnquiry.lot as EnquiryLot;

function renderLot(patch: Partial<EnquiryLot> = {}) {
  return render(
    <StaffTooltipProvider>
      <LotSection lot={{ ...base, ...patch }} />
    </StaffTooltipProvider>,
  );
}

describe("LotSection", () => {
  it("shows the lot as sent: number and title linked to the Bid admin lot, artist, sale, estimate", () => {
    renderLot();
    expect(screen.getByRole("heading", { level: 2, name: "Lot" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lot 12 · Untitled (Blue)" })).toHaveAttribute(
      "href",
      `/admin/lots/${base.lotId}`,
    );
    expect(screen.getByText(/Jane Doe/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Modern and Post-War Art" })).toHaveAttribute(
      "href",
      `/admin/sales/${base.saleId}`,
    );
    expect(screen.getByText(/£2,000\.00.*£3,000\.00/)).toBeInTheDocument();
    expect(screen.getByText("Not sold")).toBeInTheDocument();
    expect(screen.getByText("Now:")).toBeInTheDocument();
  });

  it("links to the lot page on lax bid", () => {
    renderLot();
    expect(screen.getByRole("link", { name: "View on lax bid" })).toHaveAttribute(
      "href",
      `/lot/untitled-blue/${base.lotId}`,
    );
  });

  it("says when the lot has since sold, with the day", () => {
    renderLot({ now: { kind: "sold", on: "2026-12-20T18:00:00.000Z" } });
    expect(screen.getByText(/Sold on .*20 Dec/)).toBeInTheDocument();
    expect(screen.queryByText("Not sold")).not.toBeInTheDocument();
  });

  it("says Not sold when the lot closed without a sale", () => {
    renderLot({ now: { kind: "not_sold" } });
    expect(screen.getByText("Not sold")).toBeInTheDocument();
  });

  it("says when the lot is offered again", () => {
    renderLot({ now: { kind: "offered_again" } });
    expect(screen.getByText("Offered again")).toBeInTheDocument();
  });

  it("says when the lot was withdrawn", () => {
    renderLot({ now: { kind: "withdrawn" } });
    expect(screen.getByText("Withdrawn")).toBeInTheDocument();
  });

  it("keeps the snapshot of a deleted lot but drops the links to it", () => {
    renderLot({ lotId: null, now: { kind: "deleted" } });
    expect(screen.getByText("Lot 12 · Untitled (Blue)")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Lot 12 · Untitled (Blue)" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View on lax bid" })).not.toBeInTheDocument();
    expect(screen.getByText("Lot deleted")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Modern and Post-War Art" })).toBeInTheDocument();
  });

  it("shows the placeholder, not a broken image, when there is no picture", () => {
    const { container } = renderLot({ picturePath: null });
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Lot 12 · Untitled (Blue)")).toBeInTheDocument();
  });

  it("leaves the estimate out when the lot had none", () => {
    renderLot({ estimateLowMinor: null, estimateHighMinor: null, estimateCurrency: null });
    expect(screen.queryByText(/Estimate/)).not.toBeInTheDocument();
  });

  it("shows the title alone for a lot with no number, and leaves the artist out when unknown", () => {
    renderLot({ lotNumber: null, artistName: null });
    expect(screen.getByRole("link", { name: "Untitled (Blue)" })).toBeInTheDocument();
    expect(screen.queryByText(/Jane Doe/)).not.toBeInTheDocument();
  });
});
