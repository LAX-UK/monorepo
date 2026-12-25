import { BUYER_DEFAULT, offer } from "@/lib/admin/reoffer/reoffer-fixtures";
import { StaffTooltipProvider } from "@auction/staff-ui";
import type { ReinvoiceStatus } from "@auction/validators";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BuyerDefaultCard } from "./buyer-default-card";

const refresh = vi.fn();
const reinvoice = vi.fn();
const notifySuccess = vi.fn();
const hostedReauth = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/actions/admin/admin-reinvoice", () => ({
  adminReinvoiceResultAction: (...a: unknown[]) => reinvoice(...a),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: (title: string) => notifySuccess(title), error: vi.fn() },
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: (...a: unknown[]) => hostedReauth(...a),
  recentReauthAttempt: () => false,
}));

const INVOICE = BUYER_DEFAULT.voidedInvoiceId as string;
const LOT = { id: "lot-1", title: "The Winter Study" };

const available: ReinvoiceStatus = {
  state: "available",
  canAct: true,
  invoiceId: INVOICE,
  creditedInvoiceNumber: "LAX-B-2026-0412",
  lotTitle: LOT.title,
  buyerAccountName: "Defaulting Ltd",
  totalMinor: 11_440_000,
  lateMoneyMinor: null,
};

function renderCard(status: ReinvoiceStatus | null) {
  return render(
    <StaffTooltipProvider>
      <BuyerDefaultCard
        buyerDefault={BUYER_DEFAULT}
        latestOffer={offer()}
        lot={LOT}
        reinvoice={status}
      />
    </StaffTooltipProvider>,
  );
}

const openDialog = () => {
  fireEvent.click(screen.getByRole("button", { name: "Re-invoice" }));
  return screen.getByRole("dialog");
};

beforeEach(() => {
  for (const fn of [refresh, reinvoice, notifySuccess, hostedReauth]) fn.mockReset();
  reinvoice.mockResolvedValue({
    ok: true,
    data: { newInvoiceId: "new-1", lotId: LOT.id, totalMinor: 11_440_000, paid: false },
  });
});

describe("Re-invoice on the Buyer default card", () => {
  it("is available: says what it does and offers the button", () => {
    renderCard(available);
    expect(screen.getByText("New invoice")).toBeInTheDocument();
    expect(
      screen.getByText(
        /The buyer can be invoiced again for this sale\. The cancelled invoice and its credit note stay as they are\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-invoice" })).toBeEnabled();
  });

  it("confirms first: the dialog names the lot, the invoice, the total and the buyer, and asks why", () => {
    renderCard(available);
    const dialog = openDialog();
    expect(
      within(dialog).getByText("Raise a new invoice for The Winter Study?"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("LAX-B-2026-0412")).toBeInTheDocument();
    // The total is read from its own row: the late-money copy can show the same figure elsewhere.
    const totalRow = within(dialog).getByText("New invoice total").parentElement as HTMLElement;
    expect(within(totalRow).getByText("£114,400.00")).toBeInTheDocument();
    expect(within(dialog).getByText("Defaulting Ltd")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Raise new invoice" })).toBeInTheDocument();
    expect(reinvoice).not.toHaveBeenCalled();
  });

  it("saves with the reason and one key, then says it is done and refreshes", async () => {
    renderCard(available);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "Paid by bank transfer the day after" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
    await waitFor(() => expect(reinvoice).toHaveBeenCalledTimes(1));
    const call = reinvoice.mock.calls[0]?.[0] as Record<string, string>;
    expect(call).toMatchObject({
      lotId: "lot-1",
      invoiceId: INVOICE,
      reason: "Paid by bank transfer the day after",
    });
    expect((call.idempotencyKey ?? "").length).toBeGreaterThanOrEqual(8);
    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith("New invoice raised"));
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the dialog busy while saving, so it cannot be submitted twice", async () => {
    let finish: (value: unknown) => void = () => {};
    reinvoice.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderCard(available);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
    const confirm = within(dialog).getByRole("button", { name: "Raise new invoice" });
    fireEvent.click(confirm);
    await waitFor(() => expect(reinvoice).toHaveBeenCalledTimes(1));
    const busyNow = screen.getByRole("button", { name: /Raise new invoice/ });
    expect(
      busyNow.hasAttribute("disabled") ||
        busyNow.getAttribute("aria-disabled") === "true" ||
        busyNow.getAttribute("aria-busy") === "true",
    ).toBe(true);
    fireEvent.click(confirm);
    expect(reinvoice).toHaveBeenCalledTimes(1);
    finish({ ok: true, data: { newInvoiceId: "n", lotId: "lot-1", totalMinor: 1, paid: false } });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("keeps a refusal that changes nothing in the dialog in the API's words, with the reason still typed", async () => {
    reinvoice.mockResolvedValue({
      ok: false,
      error: "The new invoice was not raised. Nothing was changed.",
      status: 500,
    });
    renderCard(available);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
    expect(await within(dialog).findByText("That did not go through")).toBeInTheDocument();
    expect(
      within(dialog).getByText("The new invoice was not raised. Nothing was changed."),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox")).toHaveValue("Paid");
    expect(refresh).not.toHaveBeenCalled();
    expect(notifySuccess).not.toHaveBeenCalled();
  });

  it.each([
    "sold_again",
    "offer_open",
    "money_paused",
    "not_latest_default",
    "late_money_overpaid",
    "late_money_held",
    "late_money_refunded",
  ])(
    "reads the page again when the sale moved on (%s), and keeps the words in the dialog",
    async (code) => {
      reinvoice.mockResolvedValue({
        ok: false,
        error: "The sale has moved on.",
        status: 409,
        errorCode: code,
      });
      renderCard(available);
      const dialog = openDialog();
      fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
      expect(await within(dialog).findByText("The sale has moved on.")).toBeInTheDocument();
      expect(refresh).toHaveBeenCalledTimes(1);
    },
  );

  it("closes into the done state when a new invoice already exists", async () => {
    reinvoice.mockResolvedValue({
      ok: false,
      error: "A new invoice has already been raised for this sale.",
      status: 409,
      errorCode: "already_followed",
    });
    renderCard(available);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
    expect(await screen.findByTestId("reinvoice-done")).toHaveTextContent(
      "A new invoice has been raised for this sale.",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-invoice" })).not.toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("tells staff to contact the buyer, because lax sends no notice, and keeps the reason help short", () => {
    renderCard(available);
    const dialog = openDialog();
    expect(within(dialog).getByText("Tell the buyer")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/lax does not tell the buyer that the sale is back on/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Kept in the audit log.")).toBeInTheDocument();
  });

  it("says the buyer has already paid, and that the payment is applied, when money arrived first", async () => {
    reinvoice.mockResolvedValue({
      ok: true,
      data: { newInvoiceId: "new-1", lotId: LOT.id, totalMinor: 11_440_000, paid: true },
    });
    renderCard({ ...available, lateMoneyMinor: 11_440_000 });
    const dialog = openDialog();
    expect(
      within(dialog).getByText(/has already paid since the sale was cancelled/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Already paid")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith("New invoice raised and paid"));
  });

  it("asks for a fresh sign-in when the API wants one, without showing an error", async () => {
    reinvoice.mockResolvedValue({
      ok: false,
      error: "Confirm it's you to continue.",
      status: 403,
      code: "step_up_required",
    });
    renderCard(available);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
    expect(await screen.findByText(/confirm it.s you/i)).toBeInTheDocument();
    expect(screen.queryByText("That did not go through")).not.toBeInTheDocument();
  });

  it("uses a new key each time the dialog is opened", async () => {
    renderCard(available);
    for (let i = 0; i < 2; i++) {
      const dialog = openDialog();
      fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Paid" } });
      reinvoice.mockResolvedValueOnce({ ok: false, error: "No.", status: 409 });
      fireEvent.click(within(dialog).getByRole("button", { name: "Raise new invoice" }));
      await within(dialog).findByText("No.");
      const cancel = within(dialog).getByRole("button", { name: "Cancel" });
      await waitFor(() => expect(cancel).toBeEnabled());
      fireEvent.click(cancel);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    const keys = reinvoice.mock.calls.map(
      (c) => (c[0] as { idempotencyKey: string }).idempotencyKey,
    );
    expect(new Set(keys).size).toBe(2);
  });

  it("is not available: says why, with no button", () => {
    renderCard({
      state: "not_available",
      canAct: true,
      invoiceId: INVOICE,
      code: "offer_open",
      reason: "An offer to the next bidder is open. Withdraw it before raising a new invoice.",
    });
    expect(screen.getByText("Not available")).toBeInTheDocument();
    expect(
      screen.getByText(
        "An offer to the next bidder is open. Withdraw it before raising a new invoice.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-invoice" })).not.toBeInTheDocument();
  });

  it("has no button for someone without finance access, and says what they need", () => {
    renderCard({ state: "available", canAct: false, invoiceId: INVOICE });
    expect(screen.getByText("You need finance access to raise a new invoice.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-invoice" })).not.toBeInTheDocument();
  });

  it("shows someone without finance access that the sale was re-invoiced, and no claimable amount", () => {
    renderCard({
      state: "done",
      canAct: false,
      invoiceId: INVOICE,
      newInvoiceId: "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11",
      newInvoiceNumber: "LAX-B-2026-0500",
    });
    expect(screen.getByText("New invoice")).toBeInTheDocument();
    expect(screen.getByText("Invoice LAX-B-2026-0500")).toBeInTheDocument();
    expect(screen.queryByText("Claimable")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-invoice" })).not.toBeInTheDocument();
  });

  it("is done: says a new invoice was raised, and offers nothing more", () => {
    renderCard({
      state: "done",
      canAct: true,
      invoiceId: INVOICE,
      newInvoiceId: "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11",
      newInvoiceNumber: "LAX-B-2026-0500",
    });
    expect(screen.getByText("A new invoice has been raised for this sale.")).toBeInTheDocument();
    expect(screen.getByText("Invoice LAX-B-2026-0500")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-invoice" })).not.toBeInTheDocument();
  });

  it("hides the claimable shortfall once the sale is invoiced again, and states the bidding pause as it is", () => {
    const withShortfall = offer({
      claimableShortfall: {
        totalMinor: 500_000,
        hammerDifferenceMinor: 400_000,
        premiumLostMinor: 100_000,
      },
    });
    const done: ReinvoiceStatus = {
      state: "done",
      canAct: true,
      invoiceId: INVOICE,
      newInvoiceId: "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11",
      newInvoiceNumber: null,
    };
    const { unmount } = render(
      <StaffTooltipProvider>
        <BuyerDefaultCard
          buyerDefault={BUYER_DEFAULT}
          latestOffer={withShortfall}
          lot={LOT}
          reinvoice={available}
        />
      </StaffTooltipProvider>,
    );
    expect(screen.getByText("Claimable")).toBeInTheDocument();
    unmount();
    render(
      <StaffTooltipProvider>
        <BuyerDefaultCard
          buyerDefault={BUYER_DEFAULT}
          latestOffer={withShortfall}
          lot={LOT}
          reinvoice={done}
        />
      </StaffTooltipProvider>,
    );
    expect(screen.queryByText("Claimable")).not.toBeInTheDocument();
    // The pause is unchanged and the card does not say otherwise.
    expect(screen.getByText("Buyer's bidding")).toBeInTheDocument();
    expect(
      screen.getByText(BUYER_DEFAULT.buyerRestricted ? "Paused" : "Not paused"),
    ).toBeInTheDocument();
  });

  it("leaves the row out when the status could not be read, or the lot is not given", () => {
    renderCard(null);
    expect(screen.queryByText("New invoice")).not.toBeInTheDocument();
    expect(screen.getByText("Buyer default")).toBeInTheDocument();
  });
});
