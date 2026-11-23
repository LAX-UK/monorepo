// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/1",
  useSearchParams: () => new URLSearchParams(),
}));
const requestOrderRefund = vi.fn();
vi.mock("@/server/application/admin-operations-actions.server", () => ({
  requestOrderRefund,
}));
vi.mock("@/server/domain/order-detail.vm", () => ({
  REFUND_REASON_OPTIONS: [{ value: "goodwill", label: "Goodwill" }],
  refundTargetOptions: () => [{ id: "", label: "Whole order" }],
  refundableRemainingPence: () => 10000,
  frameRefundWithPrint: () => ({ framePence: 0, frameMade: false }),
  refundSuccessMessage: (amount: number) => `Refund of ${amount} requested`,
}));

// jsdom has no layout; the reason select scrolls its chosen option into view.
Element.prototype.scrollIntoView ??= () => {};

const { RefundDialog } = await import("./refund-dialog.client");

const detail = {
  orderId: "11111111-1111-4111-8111-111111111111",
  reference: "LAX-1",
} as AdminOrderDetail;

/** Fills in a full goodwill refund and sends it. */
async function refundInFull() {
  render(<RefundDialog detail={detail} open onOpenChange={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Use £100.00" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Reason" }));
  fireEvent.click(await screen.findByRole("option", { name: "Goodwill" }));
  fireEvent.click(screen.getByRole("button", { name: "Refund £100.00" }));
}

describe("RefundDialog", () => {
  afterEach(cleanup);

  it("starts with the cursor on the amount", async () => {
    render(<RefundDialog detail={detail} open onOpenChange={() => {}} />);
    const amount = await screen.findByPlaceholderText("0.00");
    await vi.waitFor(() => expect(document.activeElement).toBe(amount));
  });

  it("shows the full-amount button as a button with the amount on it", () => {
    render(<RefundDialog detail={detail} open onOpenChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Use £100.00" })).toBeEnabled();
  });

  it("asks to confirm it's you in a dialog, keeping the amount and reason (STF-3)", async () => {
    requestOrderRefund.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    await refundInFull();

    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toHaveTextContent(
      "To refund £100.00, sign in again.",
    );
    expect(screen.queryByRole("link", { name: "Sign in again" })).toBeNull();
    expect(screen.getByPlaceholderText("0.00")).toHaveValue("100.00");
  });

  it("keeps any other failure in the dialog as a notice", async () => {
    requestOrderRefund.mockResolvedValue({ ok: false, kind: "failed", message: "Stripe is down" });
    await refundInFull();

    expect(await screen.findByRole("alert")).toHaveTextContent("Stripe is down");
    expect(screen.queryByRole("dialog", { name: "Confirm it’s you" })).toBeNull();
  });
});
