// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  refundTargetRemainingPence: () => 10000,
  refundPurposeMissing: () => false,
  DELIVERY_REFUND_TARGET: "delivery",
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
  beforeEach(() => {
    sessionStorage.clear();
    requestOrderRefund.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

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

  it("signs in afresh, keeps the refund for the return, and puts it back without sending it", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "?tab=money", assign });
    requestOrderRefund.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    await refundInFull();
    fireEvent.change(screen.getByRole("textbox", { name: /Note for the record/ }), {
      target: { value: "Frame arrived cracked" },
    });
    const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    fireEvent.click(within(stepUp).getByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith(
      `/api/auth/login?reauth=1&returnTo=${encodeURIComponent("/orders/1?tab=money")}`,
    );
    cleanup();
    requestOrderRefund.mockClear();

    // Back on the order: the dialog opens with what was typed, and nothing has been sent.
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <RefundDialog detail={detail} open={false} onOpenChange={onOpenChange} />,
    );
    expect(onOpenChange).toHaveBeenCalledWith(true);
    rerender(<RefundDialog detail={detail} open onOpenChange={onOpenChange} />);
    expect(await screen.findByText("Your refund is as you left it")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("0.00")).toHaveValue("100.00");
    expect(screen.getByRole("textbox", { name: /Note for the record/ })).toHaveValue(
      "Frame arrived cracked",
    );
    expect(screen.getByRole("button", { name: "Refund £100.00" })).toBeEnabled();
    expect(requestOrderRefund).not.toHaveBeenCalled();
    // The draft is taken once: a second visit starts empty.
    cleanup();
    const again = vi.fn();
    render(<RefundDialog detail={detail} open={false} onOpenChange={again} />);
    expect(again).not.toHaveBeenCalled();
  });

  it("says the sign-in could not be confirmed when the refund still asks after signing in again", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    requestOrderRefund.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    await refundInFull();
    const first = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(within(first).queryByText("We could not confirm your sign-in")).toBeNull();
    fireEvent.click(within(first).getByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledOnce();
    cleanup();

    // Back from signing in, the refund is tried again and the server still asks.
    await refundInFull();
    const second = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(within(second).getByRole("alert")).toHaveTextContent(
      "We could not confirm your sign-in",
    );
    expect(within(second).getByRole("alert")).toHaveTextContent(
      "Sign out, sign back in, then try the action again.",
    );
  });

  it("forgets the loop guard once a refund goes through", async () => {
    sessionStorage.setItem("lax-admin:step-up-reauth-at", String(Date.now()));
    requestOrderRefund.mockResolvedValue({ ok: true, data: {} });
    await refundInFull();
    await vi.waitFor(() =>
      expect(sessionStorage.getItem("lax-admin:step-up-reauth-at")).toBeNull(),
    );
  });
});
