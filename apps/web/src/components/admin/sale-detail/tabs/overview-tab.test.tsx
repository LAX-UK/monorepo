import type { SaleAtgCardModel } from "@/lib/admin/sales/sale-atg-card.vm";
import type { Sale } from "@auction/types";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SaleOverviewTab } from "./overview-tab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/admin-atg", () => ({ adminAtgSaleActionResultAction: vi.fn() }));
vi.mock("@/components/admin/staff/use-staff-confirm", () => ({
  useStaffConfirm: () => ({ ask: vi.fn(), dialog: null }),
}));

const sale = {
  id: "s1",
  title: "Prints",
  status: "draft",
  deliveryMode: "online",
  startTime: new Date("2026-11-22T18:00:00Z"),
  endTime: new Date("2026-12-13T19:00:00Z"),
  currency: "GBP",
} as unknown as Sale;

const atgCard: SaleAtgCardModel = {
  title: "This sale runs on ATG",
  status: { label: "Live", tone: "neutral", shape: "live" },
  rows: [],
  atg: { refusal: "x", closable: false, openLots: 0, checkable: false, publicUrl: null },
  publicUrl: null,
  atgTabHref: "/admin/sales/s1/atg",
};

describe("SaleOverviewTab for a sale on ATG", () => {
  it("shows the Buyer's premium and Bids by channel for a sale LAX runs", () => {
    render(<SaleOverviewTab saleId="s1" sale={sale} lots={[]} registrationCount={0} />);
    expect(screen.getByText("Buyer's premium")).toBeInTheDocument();
    expect(screen.getByText("Bids by channel")).toBeInTheDocument();
  });

  it("leaves out the Buyer's premium and Bids by channel, which are set and held on ATG", () => {
    render(
      <SaleOverviewTab saleId="s1" sale={sale} lots={[]} registrationCount={0} atgCard={atgCard} />,
    );
    expect(screen.getByText("This sale runs on ATG")).toBeInTheDocument();
    expect(screen.queryByText("Buyer's premium")).not.toBeInTheDocument();
    expect(screen.queryByText("Bids by channel")).not.toBeInTheDocument();
  });
});
