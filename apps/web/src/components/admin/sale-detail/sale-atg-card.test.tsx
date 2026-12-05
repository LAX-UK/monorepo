import type { SaleAtgCardModel } from "@/lib/admin/sales/sale-atg-card.vm";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SaleAtgCard } from "./sale-atg-card";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/admin-atg", () => ({ adminAtgSaleActionResultAction: vi.fn() }));
vi.mock("@/components/admin/staff/use-staff-confirm", () => ({
  useStaffConfirm: () => ({ ask: vi.fn(), dialog: null }),
}));

const TAB = "/admin/sales/s1/atg";

const model = (patch: Partial<SaleAtgCardModel> = {}): SaleAtgCardModel => ({
  title: "This sale runs on ATG",
  status: { label: "Bidding closed", tone: "warning", shape: "dot" },
  rows: [
    { id: "lots", label: "Lots on ATG", value: "265", tone: "default" },
    { id: "next", label: "Next step", value: "Close it on ATG", tone: "warning", href: TAB },
    { id: "sync", label: "Sync", value: "ATG sync error", tone: "danger", href: TAB },
  ],
  note: "Bidding happens on LAX Auctions, run by ATG.",
  atg: {
    refusal: "Bidding has finished on ATG. Close the ATG auction first.",
    closable: true,
    openLots: 0,
    checkable: true,
    publicUrl: "https://auctions.example/sale/modern-prints",
  },
  publicUrl: "https://auctions.example/sale/modern-prints",
  atgTabHref: TAB,
  ...patch,
});

function renderCard(canManageAtg: boolean, patch: Partial<SaleAtgCardModel> = {}) {
  render(
    <SaleAtgCard saleId="s1" saleTitle="Prints" model={model(patch)} canManageAtg={canManageAtg} />,
  );
}

describe("SaleAtgCard", () => {
  it("gives staff who manage ATG every action and links its notes to the ATG tab", () => {
    renderCard(true);
    expect(screen.getByRole("link", { name: "Open on LAX Auctions" })).toHaveAttribute(
      "href",
      "https://auctions.example/sale/modern-prints",
    );
    expect(screen.getByRole("link", { name: "Open ATG sync" })).toHaveAttribute("href", TAB);
    expect(screen.getByRole("button", { name: "Check ATG now" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Close it on ATG" })).toHaveAttribute("href", TAB);
    expect(screen.getByRole("link", { name: "ATG sync error" })).toHaveAttribute("href", TAB);
  });

  it("gives everyone else the facts and the public link, with no ATG action and no ATG link", () => {
    renderCard(false);
    expect(screen.getByText("Bidding closed")).toBeInTheDocument();
    expect(screen.getByText("265")).toBeInTheDocument();
    expect(screen.getByText("Close it on ATG")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open on LAX Auctions" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open ATG sync" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check ATG now" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close on ATG" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("offers a check only while the sync polls, and a close only when the sale can be closed", () => {
    renderCard(true, {
      atg: { refusal: "x", closable: false, openLots: 3, checkable: false, publicUrl: null },
      publicUrl: null,
    });
    expect(screen.queryByRole("button", { name: "Check ATG now" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close on ATG" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open on LAX Auctions" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open ATG sync" })).toBeInTheDocument();
  });

  it("shows no buttons at all to read-only staff when there is no public link", () => {
    renderCard(false, { publicUrl: null });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
