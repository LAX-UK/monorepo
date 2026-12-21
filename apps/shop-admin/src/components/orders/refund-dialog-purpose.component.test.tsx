// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { REFUND_PURPOSE_REQUIRED_MESSAGE } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/1",
  useSearchParams: () => new URLSearchParams(),
}));
const requestOrderRefund = vi.fn();
vi.mock("@/server/application/admin-operations-actions.server", () => ({ requestOrderRefund }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

// jsdom has no layout: the pickers scroll the chosen option into view and the radios measure.
Element.prototype.scrollIntoView ??= () => {};
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const { RefundDialog } = await import("./refund-dialog.client");

const LINE = "11111111-0000-4000-8000-000000000001";

/** An order of one £80.00 print and £12.00 delivery: £92.00 in all. */
function order(overrides: Partial<AdminOrderDetail> = {}): AdminOrderDetail {
  return {
    orderId: "d701e66d-0000-4000-8000-000000000000",
    reference: "LAX-10432",
    status: "paid",
    fulfilment: "uk_insured_delivery",
    totalPence: 9_200,
    deliveryPence: 1_200,
    buyerSubjectId: "buyer",
    buyerName: "Robert Thorne",
    buyerEmail: "robert@example.com",
    stripeCheckoutSessionId: null,
    stripePaymentIntentId: null,
    paidAt: "2026-10-14T21:31:00.000Z",
    createdAt: "2026-10-14T21:29:00.000Z",
    lines: [
      {
        orderLineId: LINE,
        artworkId: "a1",
        artworkTitle: "Harbour Print",
        productTitle: null,
        sku: null,
        editionId: "e1",
        editionNumber: 12,
        unitPricePence: 8_000,
        sellerPartyId: null,
        production: null,
      },
    ],
    fulfilmentRecord: null,
    refunds: [],
    activity: [],
    ...overrides,
  };
}

const deliveryRefund = (
  status: "pending" | "succeeded" | "failed",
  amountPence = 1_200,
): AdminOrderDetail["refunds"][number] => ({
  refundId: `r-${status}-${amountPence}`,
  orderLineId: null,
  amountPence,
  status,
  source: "admin",
  purpose: "delivery",
  createdAt: "2026-10-15T00:00:00Z",
});

async function choose(combobox: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name: combobox }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

function type(amount: string) {
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: amount } });
}

describe("RefundDialog: what the refund is for", () => {
  beforeEach(() => {
    sessionStorage.clear();
    requestOrderRefund.mockReset();
    requestOrderRefund.mockResolvedValue({ ok: true, data: { id: "r", status: "pending" } });
  });
  afterEach(cleanup);

  it("offers Delivery beside the whole order and each item, with what was paid", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Refund" }));
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options[0]).toContain("Whole order");
    expect(options[1]).toContain("Delivery (£12.00 paid)");
    expect(options[2]).toContain("Harbour Print");
  });

  it("does not offer Delivery when the order had no delivery charge", async () => {
    render(
      <RefundDialog
        detail={order({ deliveryPence: 0, totalPence: 8_000 })}
        open
        onOpenChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Refund" }));
    await screen.findAllByRole("option");
    expect(screen.queryByRole("option", { name: /Delivery/ })).toBeNull();
    expect(screen.getByText("The whole order, or one item on it.")).toBeInTheDocument();
  });

  it("disables Delivery once it has been refunded in full, and says why", async () => {
    render(
      <RefundDialog
        detail={order({ refunds: [deliveryRefund("succeeded")], totalPence: 9_200 })}
        open
        onOpenChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Refund" }));
    const delivery = await screen.findByRole("option", { name: /Delivery/ });
    expect(delivery).toHaveAttribute("aria-disabled", "true");
    expect(within(delivery).getByText("Delivery has been refunded in full")).toBeInTheDocument();
  });

  it("counts a failed delivery refund as not paid, so Delivery is still open", async () => {
    render(
      <RefundDialog
        detail={order({ refunds: [deliveryRefund("failed")] })}
        open
        onOpenChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Refund" }));
    expect(await screen.findByRole("option", { name: /Delivery/ })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("limits a delivery refund to the delivery charge and sends it as delivery, not on an item", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    await choose("Refund", /Delivery/);
    expect(screen.getByText("Up to £12.00 can still be refunded.")).toBeInTheDocument();
    type("12.01");
    await choose("Reason", "Damaged in transit");
    fireEvent.click(screen.getByRole("button", { name: "Refund £12.01" }));
    expect(
      await screen.findAllByText("At most £12.00 of delivery can still be refunded."),
    ).not.toHaveLength(0);
    expect(requestOrderRefund).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Use £12.00" }));
    fireEvent.click(screen.getByRole("button", { name: "Refund £12.00" }));
    await vi.waitFor(() => expect(requestOrderRefund).toHaveBeenCalledOnce());
    const sent = requestOrderRefund.mock.calls[0]?.[0];
    expect(sent).toMatchObject({
      orderId: "d701e66d-0000-4000-8000-000000000000",
      amountPence: 1_200,
      purpose: "delivery",
      reason: "damaged_in_transit",
    });
    expect(sent).not.toHaveProperty("orderLineId");
  });

  it("refuses part of the order with no item and no goodwill reason, in a summary and on the field", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    type("30");
    await choose("Reason", "Damaged in transit");
    fireEvent.click(screen.getByRole("button", { name: "Refund £30.00" }));

    const summary = await screen.findByRole("alert");
    expect(within(summary).getByText(REFUND_PURPOSE_REQUIRED_MESSAGE)).toBeInTheDocument();
    // The same words sit on the Refund field, which the summary links to.
    expect(screen.getAllByText(REFUND_PURPOSE_REQUIRED_MESSAGE)).toHaveLength(2);
    expect(screen.getByRole("combobox", { name: "Refund" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(requestOrderRefund).not.toHaveBeenCalled();
  });

  it("lets part of the order through when the reason is goodwill", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    type("30");
    await choose("Reason", "Goodwill gesture");
    fireEvent.click(screen.getByRole("button", { name: "Refund £30.00" }));
    await vi.waitFor(() => expect(requestOrderRefund).toHaveBeenCalledOnce());
    const sent = requestOrderRefund.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ amountPence: 3_000, reason: "goodwill" });
    expect(sent).not.toHaveProperty("purpose");
  });

  it("lets everything that is left through with any reason", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Use £92.00" }));
    await choose("Reason", "Damaged in transit");
    fireEvent.click(screen.getByRole("button", { name: "Refund £92.00" }));
    await vi.waitFor(() => expect(requestOrderRefund).toHaveBeenCalledOnce());
    expect(requestOrderRefund.mock.calls[0]?.[0]).toMatchObject({ amountPence: 9_200 });
  });

  it("lets part of an item through with any reason", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    await choose("Refund", /Harbour Print/);
    type("30");
    await choose("Reason", "Damaged in transit");
    fireEvent.click(screen.getByRole("button", { name: "Refund £30.00" }));
    await vi.waitFor(() => expect(requestOrderRefund).toHaveBeenCalledOnce());
    expect(requestOrderRefund.mock.calls[0]?.[0]).toMatchObject({ orderLineId: LINE });
  });

  it("clears the field error once the refund says what it is for", async () => {
    render(<RefundDialog detail={order()} open onOpenChange={() => {}} />);
    type("30");
    await choose("Reason", "Damaged in transit");
    fireEvent.click(screen.getByRole("button", { name: "Refund £30.00" }));
    await screen.findByRole("alert");

    await choose("Reason", "Goodwill gesture");
    expect(screen.queryByText(REFUND_PURPOSE_REQUIRED_MESSAGE)).toBeNull();
  });
});
