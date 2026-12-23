// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

// jsdom has no layout: the reason select scrolls its chosen option into view, and the radios
// measure themselves.
Element.prototype.scrollIntoView ??= () => {};
const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();

const { RefundDialog, checkGalleryRefund } = await import("./refund-dialog.client");

const online = {
  orderId: "11111111-1111-4111-8111-111111111111",
  reference: "LAX-1",
  salesChannel: "shop",
} as AdminOrderDetail;
const gallery = { ...online, reference: "LAX-G-1", salesChannel: "gallery" } as AdminOrderDetail;

/** Fills in a full goodwill refund, ready to send. */
async function fillFullRefund() {
  fireEvent.click(screen.getByRole("button", { name: "Use £100.00" }));
  const reason = screen.getByRole("combobox", { name: "Reason" });
  fireEvent.click(reason);
  fireEvent.click(await screen.findByRole("option", { name: "Goodwill" }));
  // The closing select hands focus back to its trigger a moment later, as a person would see it
  // before they press the button.
  await waitFor(() => expect(document.activeElement).toBe(reason));
}

describe("RefundDialog for a gallery sale", () => {
  beforeEach(() => {
    sessionStorage.clear();
    requestOrderRefund.mockReset().mockResolvedValue({ ok: true, data: {} });
  });
  afterEach(() => {
    cleanup();
  });

  it("says the money is paid back at the gallery, not through Stripe, and asks how", () => {
    render(<RefundDialog detail={gallery} open onOpenChange={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("not through Stripe");
    const group = within(dialog).getByRole("group", {
      name: "How did the gallery refund the buyer?",
    });
    for (const name of ["Card terminal", "Bank transfer", "Cash"]) {
      expect(within(group).getByRole("radio", { name })).toBeInTheDocument();
    }
  });

  it("requires the terminal receipt number for a card terminal refund: summary, inline error, focus on the summary", async () => {
    render(<RefundDialog detail={gallery} open onOpenChange={() => {}} />);
    await fillFullRefund();
    fireEvent.click(screen.getByRole("radio", { name: "Card terminal" }));
    expect(screen.getByLabelText("Terminal receipt number")).toBeInTheDocument();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Record refund of £100.00" }));
      const summary = await screen.findByRole("alert", { name: "There is a problem" });
      const links = within(summary).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute("href", "#refund-gallery-reference");
      expect(links[0]).toHaveTextContent("Enter the refund's terminal receipt number");
      await waitFor(() => expect(summary.contains(document.activeElement)).toBe(true));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(summary.contains(document.activeElement)).toBe(true);
      expect(document.activeElement?.tagName).not.toBe("INPUT");
    }
    // The inline error sits on the field itself.
    expect(screen.getByLabelText("Terminal receipt number")).toHaveAccessibleDescription(
      expect.stringContaining("Enter the refund's terminal receipt number"),
    );
    expect(requestOrderRefund).not.toHaveBeenCalled();
  });

  it("asks for the method when none is chosen, beside the other problems", async () => {
    render(<RefundDialog detail={gallery} open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Record refund" }));
    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    expect(
      within(summary)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["#refund-amount", "#refund-reason", "#refund-gallery-method"]);
    expect(
      screen.getByRole("group", { name: "How did the gallery refund the buyer?" }),
    ).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText("Choose how the gallery refunded the buyer.").length).toBe(2);
    expect(requestOrderRefund).not.toHaveBeenCalled();
  });

  it("sends galleryRefund with the trimmed reference for a card terminal refund", async () => {
    render(<RefundDialog detail={gallery} open onOpenChange={() => {}} />);
    await fillFullRefund();
    fireEvent.click(screen.getByRole("radio", { name: "Card terminal" }));
    fireEvent.change(screen.getByLabelText("Terminal receipt number"), {
      target: { value: "  T-0099 " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record refund of £100.00" }));
    await waitFor(() => expect(requestOrderRefund).toHaveBeenCalledTimes(1));
    expect(requestOrderRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: gallery.orderId,
        amountPence: 10000,
        reason: "goodwill",
        galleryRefund: { method: "card_terminal", reference: "T-0099" },
      }),
    );
  });

  it("sends a cash refund with no reference, and asks for none", async () => {
    render(<RefundDialog detail={gallery} open onOpenChange={() => {}} />);
    await fillFullRefund();
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    expect(screen.queryByRole("textbox", { name: /reference|receipt/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record refund of £100.00" }));
    await waitFor(() => expect(requestOrderRefund).toHaveBeenCalledTimes(1));
    expect(requestOrderRefund.mock.calls[0]?.[0].galleryRefund).toEqual({ method: "cash" });
  });
});

describe("RefundDialog for an online order", () => {
  beforeEach(() => {
    sessionStorage.clear();
    requestOrderRefund.mockReset().mockResolvedValue({ ok: true, data: {} });
  });
  afterEach(() => {
    cleanup();
  });

  it("asks nothing about the gallery and sends no galleryRefund", async () => {
    render(<RefundDialog detail={online} open onOpenChange={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "The payment provider returns the money to the card the customer paid with.",
    );
    expect(
      screen.queryByRole("group", { name: "How did the gallery refund the buyer?" }),
    ).toBeNull();
    await fillFullRefund();
    fireEvent.click(screen.getByRole("button", { name: "Refund £100.00" }));
    await waitFor(() => expect(requestOrderRefund).toHaveBeenCalledTimes(1));
    expect(requestOrderRefund.mock.calls[0]?.[0]).not.toHaveProperty("galleryRefund");
  });

  it("treats an order from an older shop-api, with no channel, as online", async () => {
    const { salesChannel: _omitted, ...older } = online;
    render(<RefundDialog detail={older as AdminOrderDetail} open onOpenChange={() => {}} />);
    expect(screen.queryByRole("radio", { name: "Card terminal" })).toBeNull();
    await fillFullRefund();
    fireEvent.click(screen.getByRole("button", { name: "Refund £100.00" }));
    await waitFor(() => expect(requestOrderRefund).toHaveBeenCalledTimes(1));
    expect(requestOrderRefund.mock.calls[0]?.[0]).not.toHaveProperty("galleryRefund");
  });
});

describe("checkGalleryRefund", () => {
  it("needs a method, and a reference for the card terminal and a bank transfer", () => {
    expect(checkGalleryRefund({ method: null, reference: "" })).toEqual({
      ok: false,
      errors: { method: "Choose how the gallery refunded the buyer." },
    });
    expect(checkGalleryRefund({ method: "bank_transfer", reference: " " })).toEqual({
      ok: false,
      errors: { reference: "Enter the refund's transfer reference, so finance can match it." },
    });
    expect(checkGalleryRefund({ method: "bank_transfer", reference: "x".repeat(121) }).ok).toBe(
      false,
    );
    expect(checkGalleryRefund({ method: "cash", reference: "ignored" })).toEqual({
      ok: true,
      galleryRefund: { method: "cash" },
    });
  });
});
