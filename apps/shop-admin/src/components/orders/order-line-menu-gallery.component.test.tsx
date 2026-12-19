// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LaxStaffAccessProvider } from "../lax-staff-access-provider.client";

const cancelOrderAfterPossession = vi.fn();
vi.mock("@/server/application/admin-operations-actions.server", () => ({
  cancelOrderAfterPossession,
  requestOrderRefund: vi.fn(),
  retryOrderRefund: vi.fn(),
  createProductionTask: vi.fn(),
  updateFramingTask: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/o-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@auction/ui/components/dropdown-menu", async () =>
  (await import("@/test/radix-stubs")).dropdownMenuStub(),
);

const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();
const { OrderLineMenu, galleryCancelAfterPossessionDescription } = await import(
  "./order-actions.client"
);

const line = {
  orderLineId: "22222222-2222-4222-8222-222222222222",
  editionId: "33333333-3333-4333-8333-333333333333",
  artworkTitle: "Vessel Study",
  productTitle: "Vessel Study",
  printLabel: "7/24",
  unitPricePence: 45000,
} as unknown as AdminOrderDetail["lines"][number];

const cancellation = {
  refundPence: 45000,
  framePence: 0,
  frameMade: false,
  stock: "restock_now" as const,
};

function renderMenu(gallerySale: boolean) {
  render(
    <LaxStaffAccessProvider capabilities={["refund.write"]} roleLabel="Admin">
      <OrderLineMenu line={line} cancellation={cancellation} gallerySale={gallerySale} />
    </LaxStaffAccessProvider>,
  );
  fireEvent.click(screen.getByRole("menuitem", { name: /Cancel after possession/ }));
  return screen.getByRole("dialog");
}

describe("OrderLineMenu: cancel after possession of a gallery sale", () => {
  beforeEach(() => {
    cancelOrderAfterPossession
      .mockReset()
      .mockResolvedValue({ ok: true, data: { id: "c-1", status: "cancelled" } });
  });
  afterEach(() => {
    cleanup();
  });

  it("says the gallery pays the buyer back, not Stripe, and asks how", () => {
    const dialog = renderMenu(true);
    expect(dialog).toHaveTextContent("to the buyer at the gallery, not through Stripe");
    expect(dialog).not.toHaveTextContent("customer's card");
    expect(
      within(dialog).getByRole("group", { name: "How did the gallery refund the buyer?" }),
    ).toBeInTheDocument();
  });

  it("requires the method, then the card terminal's receipt number, with summary and inline errors and focus on the summary", async () => {
    const dialog = renderMenu(true);
    const submit = within(dialog).getByRole("button", {
      name: "Cancel and record refund of £450.00",
    });
    fireEvent.click(submit);
    let summary = await within(dialog).findByRole("alert", { name: "There is a problem" });
    expect(summary).toHaveTextContent("Choose how the gallery refunded the buyer.");
    expect(
      within(dialog).getByRole("group", { name: "How did the gallery refund the buyer?" }),
    ).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(summary.contains(document.activeElement)).toBe(true));

    fireEvent.click(within(dialog).getByRole("radio", { name: "Card terminal" }));
    fireEvent.click(submit);
    summary = await within(dialog).findByRole("alert", { name: "There is a problem" });
    expect(summary).toHaveTextContent("Enter the refund's terminal receipt number");
    expect(within(dialog).getByLabelText("Terminal receipt number")).toHaveAccessibleDescription(
      expect.stringContaining("Enter the refund's terminal receipt number"),
    );
    await waitFor(() => expect(summary.contains(document.activeElement)).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    expect(cancelOrderAfterPossession).not.toHaveBeenCalled();
  });

  it("shows a refused cancellation as an alert in the dialog and keeps it open", async () => {
    cancelOrderAfterPossession.mockResolvedValue({
      ok: false,
      kind: "failed",
      message: "Action failed. Try again.",
    });
    const dialog = renderMenu(true);
    fireEvent.click(within(dialog).getByRole("radio", { name: "Bank transfer" }));
    fireEvent.change(within(dialog).getByLabelText("Transfer reference"), {
      target: { value: "BT-77" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cancel and record refund of £450.00" }),
    );
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Action failed. Try again.");
    expect(screen.getByRole("dialog")).toBe(dialog);
  });

  it("sends galleryRefund with the cancellation", async () => {
    const dialog = renderMenu(true);
    fireEvent.click(within(dialog).getByRole("radio", { name: "Bank transfer" }));
    fireEvent.change(within(dialog).getByLabelText("Transfer reference"), {
      target: { value: "BT-77" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cancel and record refund of £450.00" }),
    );
    await waitFor(() => expect(cancelOrderAfterPossession).toHaveBeenCalledTimes(1));
    expect(cancelOrderAfterPossession).toHaveBeenCalledWith(
      expect.objectContaining({
        orderLineId: line.orderLineId,
        editionId: line.editionId,
        galleryRefund: { method: "bank_transfer", reference: "BT-77" },
      }),
    );
  });
});

describe("OrderLineMenu: cancel after possession of an online order", () => {
  beforeEach(() => {
    cancelOrderAfterPossession
      .mockReset()
      .mockResolvedValue({ ok: true, data: { id: "c-1", status: "cancelled" } });
  });
  afterEach(() => {
    cleanup();
  });

  it("keeps the plain confirm, refunds to the card, and sends no galleryRefund", async () => {
    const dialog = renderMenu(false);
    expect(dialog).toHaveTextContent("to the customer's card");
    expect(within(dialog).queryByRole("radio", { name: "Card terminal" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel and refund £450.00" }));
    await waitFor(() => expect(cancelOrderAfterPossession).toHaveBeenCalledTimes(1));
    expect(cancelOrderAfterPossession.mock.calls[0]?.[0]).not.toHaveProperty("galleryRefund");
  });
});

describe("galleryCancelAfterPossessionDescription", () => {
  it("replaces the card with the gallery", () => {
    const text = galleryCancelAfterPossessionDescription(45000, "await_return");
    expect(text).toContain("This refunds £450.00 for this item to the buyer at the gallery");
    expect(text).not.toContain("customer's card");
  });
});
