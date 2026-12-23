import type { PaymentsStaffRow } from "@/lib/admin/finance/payments-staff-list.vm";
import { queuePanel } from "@/test/queue-panel";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PaymentQuickView } from "./payment-quick-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const xeroSync = vi.fn();
vi.mock("@/lib/actions/admin", () => ({
  adminPaymentXeroSyncResultAction: (id: string) => xeroSync(id),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const row: PaymentsStaffRow = {
  id: "pay_1",
  lotId: "lot_1",
  lotTitle: "Golden Hour",
  lotContext: "Lot 12 · Autumn sale",
  buyerId: "user_1",
  buyer: "Ada Lovelace",
  sellerId: "seller_1",
  amount: "£4,140.00",
  amountPence: 414_000,
  platformFee: "£414.00",
  status: "captured",
  statusPresentation: { label: "Captured", tone: "success" },
  fulfilment: null,
  createdAt: "2026-10-20T10:00:00.000Z",
  xero: { invoiceNumber: null, invoiceUrl: null, syncStatus: null, lastError: null },
  canCapture: false,
  canRefund: true,
  paidByCard: false,
};

function renderPanel(access: { canOpenLot: boolean; canOpenClient: boolean }) {
  return render(
    <StaffTooltipProvider>
      <PaymentQuickView
        row={row}
        canWritePayments
        panelProps={{ open: true, onOpenChange: vi.fn() }}
        onCapture={vi.fn()}
        onRefund={vi.fn()}
        {...access}
      />
    </StaffTooltipProvider>,
  );
}

describe("PaymentQuickView links", () => {
  it("keeps links to other records out of the header and in the menu and body", () => {
    renderPanel({ canOpenLot: true, canOpenClient: true });
    expect(screen.queryByRole("link", { name: /Open lot/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open full page" })).not.toBeInTheDocument();
    const menu = queuePanel.openMenu();
    expect(menu.getByRole("menuitem", { name: "Open lot" })).toHaveAttribute(
      "href",
      "/admin/lots/lot_1",
    );
    expect(menu.getByRole("menuitem", { name: "Open buyer" })).toHaveAttribute(
      "href",
      "/admin/clients/user_1",
    );
    expect(screen.getByRole("link", { name: "Seller profile" })).toHaveAttribute(
      "href",
      "/admin/clients/seller_1",
    );
  });

  it("shows plain text and no record links for a finance-only person", () => {
    renderPanel({ canOpenLot: false, canOpenClient: false });
    expect(screen.getAllByText("Ada Lovelace").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Open lot/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^More actions for payment/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ada Lovelace" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Seller profile" })).not.toBeInTheDocument();
  });
});

describe("PaymentQuickView record header", () => {
  it("shows the payment ID in the header with a copy button", () => {
    renderPanel({ canOpenLot: true, canOpenClient: true });
    expect(screen.getByText("pay_1")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Copy payment ID" })).toHaveLength(1);
  });
});

describe("PaymentQuickView Xero sync", () => {
  it("asks the person to sign in again when their staff sign-in is stale", async () => {
    xeroSync.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      status: 403,
      errorCode: "step_up_required",
    });
    renderPanel({ canOpenLot: true, canOpenClient: true });
    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    expect(
      await screen.findByRole("dialog", { name: "Confirm it\u2019s you" }),
    ).toBeInTheDocument();
  });
});
