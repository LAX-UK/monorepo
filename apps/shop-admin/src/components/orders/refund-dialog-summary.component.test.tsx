// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const requestOrderRefund = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/server/application/admin-operations-actions.server", () => ({
  requestOrderRefund,
}));
vi.mock("@/server/domain/order-detail.vm", () => ({
  REFUND_REASON_OPTIONS: [{ value: "goodwill", label: "Goodwill" }],
  refundTargetOptions: () => [{ id: "", label: "Whole order" }],
  refundTargetRemainingPence: () => 10000,
  refundPurposeMissing: () => false,
  DELIVERY_REFUND_TARGET: "delivery",
  frameRefundWithPrint: () => ({ framePence: 0, frameMade: false }),
  refundSuccessMessage: (amount: number) => `Refund of ${amount} requested`,
}));

const { RefundDialog } = await import("./refund-dialog.client");

const detail = {
  orderId: "11111111-1111-4111-8111-111111111111",
  reference: "LAX-1",
} as AdminOrderDetail;

describe("RefundDialog error summary (STF-67)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists a single problem in the summary, linked to its field", async () => {
    render(<RefundDialog detail={detail} open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Use £100.00" }));
    fireEvent.click(screen.getByRole("button", { name: "Refund £100.00" }));

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    const links = within(summary).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "#refund-reason");
    expect(requestOrderRefund).not.toHaveBeenCalled();
  });

  it("lists every problem when there are two", async () => {
    render(<RefundDialog detail={detail} open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Refund" }));

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    expect(within(summary).getAllByRole("link")).toHaveLength(2);
  });
});
