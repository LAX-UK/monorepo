// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const markRefundReplaced = vi.fn();
const refresh = vi.fn();
vi.mock("@/server/application/admin-operations-actions.server", () => ({
  markRefundReplaced,
  retryOrderRefund: vi.fn(),
  settleRefundOutsideLax: vi.fn(),
  cancelOrderAfterPossession: vi.fn(),
  createProductionTask: vi.fn(),
  updateFramingTask: vi.fn(),
  requestOrderRefund: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  usePathname: () => "/orders/o-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

Element.prototype.scrollIntoView ??= () => {};
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const { RefundReplacedDialog, validateRefundReplaced } = await import(
  "./refund-replaced-dialog.client"
);
const { FailedRefundActions } = await import("./order-actions.client");
const { replacementRefundOptions, replacedByNote } = await import(
  "@/server/domain/order-detail.vm"
);

const FAILED = "aaaaaaaa-0000-4000-8000-000000000001";
const LATER = "bbbbbbbb-0000-4000-8000-000000000002";
const EARLIER = "cccccccc-0000-4000-8000-000000000003";

const replacements = [
  { id: LATER, label: "£60.00", description: "Mon 14 Dec · Refunded · Whole order" },
];

function renderDialog(options: readonly (typeof replacements)[number][] = replacements) {
  return render(
    <RefundReplacedDialog
      refundId={FAILED}
      amountPence={6_000}
      itemLabel="Harbour Print, edition 12"
      failureReason="The card has expired or was closed"
      replacements={options}
      open
      onOpenChange={() => {}}
    />,
  );
}

describe("RefundReplacedDialog", () => {
  beforeEach(() => {
    markRefundReplaced.mockReset();
    markRefundReplaced.mockResolvedValue({ ok: true, data: { id: FAILED, status: "cancelled" } });
  });
  afterEach(cleanup);

  it("says what it does, and shows the refund being closed", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: "Replaced by another refund" });
    expect(dialog).toHaveTextContent("This refund is closed and stops holding the artist's payout");
    expect(dialog).toHaveTextContent("It cannot be undone");
    expect(dialog).toHaveTextContent("£60.00");
    expect(dialog).toHaveTextContent("Harbour Print, edition 12");
    expect(dialog).toHaveTextContent("The card has expired or was closed");
    expect(screen.getByRole("button", { name: "Close refund of £60.00" })).toBeEnabled();
  });

  it("asks for both fields: a summary at the top and an error on each field", () => {
    expect(validateRefundReplaced({ replacementId: "", note: " " })).toEqual({
      replacement: "Choose the refund that replaced this one.",
      note: "Say what replaced this refund.",
    });
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Close refund of £60.00" }));
    const summary = screen.getByRole("alert");
    expect(within(summary).getByText("Choose the refund that replaced this one.")).toBeVisible();
    expect(within(summary).getByText("Say what replaced this refund.")).toBeVisible();
    expect(screen.getAllByText("Say what replaced this refund.")).toHaveLength(2);
    expect(markRefundReplaced).not.toHaveBeenCalled();
  });

  it("sends the chosen refund and the trimmed note with the idempotency key", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("combobox", { name: "Refund that replaced it" }));
    fireEvent.click(await screen.findByRole("option", { name: /£60\.00/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), {
      target: { value: "  Refunded again from the order page  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close refund of £60.00" }));
    await waitFor(() => expect(markRefundReplaced).toHaveBeenCalledOnce());
    expect(markRefundReplaced).toHaveBeenCalledWith({
      refundId: FAILED,
      replacedByRefundId: LATER,
      note: "Refunded again from the order page",
      idempotencyKey: expect.any(String),
    });
  });

  it("keeps a failure in the dialog as a notice, with nothing closed", async () => {
    markRefundReplaced.mockResolvedValue({
      ok: false,
      kind: "failed",
      message: "The refund you chose is not being sent or paid, so it cannot replace this one",
    });
    renderDialog();
    fireEvent.click(screen.getByRole("combobox", { name: "Refund that replaced it" }));
    fireEvent.click(await screen.findByRole("option", { name: /£60\.00/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Again" } });
    fireEvent.click(screen.getByRole("button", { name: "Close refund of £60.00" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("cannot replace this one");
  });

  it("asks to confirm it's you when the sign-in is not recent", async () => {
    markRefundReplaced.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    renderDialog();
    fireEvent.click(screen.getByRole("combobox", { name: "Refund that replaced it" }));
    fireEvent.click(await screen.findByRole("option", { name: /£60\.00/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Again" } });
    fireEvent.click(screen.getByRole("button", { name: "Close refund of £60.00" }));
    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toBeInTheDocument();
  });

  it("with no later refund to choose, says to make one first and cannot be sent", () => {
    renderDialog([]);
    expect(screen.getByText("No later refund to choose")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close refund of £60.00" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Note" })).toBeDisabled();
  });
});

describe("a failed refund's actions", () => {
  afterEach(cleanup);

  it("lists Replaced by another refund beside Retry and Mark as refunded outside lax", () => {
    render(
      <FailedRefundActions
        refundId={FAILED}
        amountPence={6_000}
        itemLabel="Whole order"
        failureReason={null}
        replacements={replacements}
      />,
    );
    expect(screen.getByRole("button", { name: /Retry refund of £60\.00/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /as refunded outside lax/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /as replaced by another refund/ }));
    expect(screen.getByRole("dialog", { name: "Replaced by another refund" })).toBeInTheDocument();
  });
});

describe("replacing a failed refund, as the order reads", () => {
  const refund = (
    id: string,
    status: string,
    createdAt: string,
    extra: Partial<AdminOrderDetail["refunds"][number]> = {},
  ): AdminOrderDetail["refunds"][number] => ({
    refundId: id,
    orderLineId: null,
    amountPence: 6_000,
    status,
    source: "admin",
    createdAt,
    ...extra,
  });
  const detail = (refunds: AdminOrderDetail["refunds"]) =>
    ({ orderId: "o-1", lines: [], refunds }) as unknown as AdminOrderDetail;

  it("offers only later refunds that are pending or paid, newest first", () => {
    const options = replacementRefundOptions(
      detail([
        refund(FAILED, "failed", "2026-12-14T10:00:00Z"),
        refund(EARLIER, "succeeded", "2026-12-13T10:00:00Z"),
        refund(LATER, "succeeded", "2026-12-14T11:00:00Z"),
        refund("dddddddd-0000-4000-8000-000000000004", "failed", "2026-12-14T12:00:00Z"),
        refund("eeeeeeee-0000-4000-8000-000000000005", "pending", "2026-12-14T13:00:00Z"),
      ]),
      FAILED,
    );
    expect(options.map((option) => option.id)).toEqual([
      "eeeeeeee-0000-4000-8000-000000000005",
      LATER,
    ]);
    // The kit's one date style: the weekday leads ("Mon 14 Dec").
    expect(options[1]?.label).toBe("£60.00");
    expect(options[1]?.description).toMatch(/^\w{3} 14 Dec( 2026)? · Refunded · Whole order$/);
  });

  it("reads the closed refund as replaced, with which refund, who and the note", () => {
    const closed = refund(FAILED, "cancelled", "2026-12-14T10:00:00Z", {
      replacedBy: {
        refundId: LATER,
        amountPence: 6_000,
        createdAt: "2026-12-14T11:00:00Z",
        note: "Refunded again from the order page.",
        at: "2026-12-14T12:00:00Z",
        byName: "R. Patel",
      },
    });
    expect(replacedByNote(closed)).toMatch(
      /^Replaced by refund of £60\.00 on \w{3} 14 Dec( 2026)?\. Refunded again from the order page\. Recorded by R\. Patel\.$/,
    );
    expect(replacedByNote(refund(FAILED, "cancelled", "2026-12-14T10:00:00Z"))).toBeNull();
  });
});
