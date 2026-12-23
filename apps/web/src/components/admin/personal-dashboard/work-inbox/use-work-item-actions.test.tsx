// @vitest-environment jsdom
import {
  NOTHING_TO_REFUND,
  OVER_ONLINE_LIMIT_RELEASE_BLOCKED,
} from "@/lib/admin/finance/manual-review-copy";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const refresh = vi.fn();
const execute = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("@/lib/actions/admin/admin-work-item-actions", () => ({
  executeWorkItemActionAction: (...args: unknown[]) => execute(...args),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));
vi.mock("@/lib/actions/admin-submissions", () => ({
  adminRejectSubmissionResultAction: vi.fn(),
}));
vi.mock("@/lib/actions/admin", () => ({
  adminDeclineConditionReportResultAction: vi.fn(),
  adminDecideSaleRegistrationResultAction: vi.fn(),
}));

const { useWorkItemActions } = await import("./use-work-item-actions");

const base: AdminWorkItem = {
  id: "submission:sub-1",
  kind: "submission_review",
  domain: "catalogue",
  title: "Blue interior",
  subtitle: null,
  hint: null,
  href: "/admin/submissions/sub-1",
  saleId: null,
  createdAt: "2026-11-05T09:00:00.000Z",
  sourceUpdatedAt: "2026-11-05T09:00:00.000Z",
  dueAt: null,
  severity: "medium",
  assignedToUserId: null,
  actions: ["start_review", "reject", "assign_to_me"],
};

function Harness({ item }: { item: AdminWorkItem }) {
  const actions = useWorkItemActions();
  return (
    <>
      {actions.actionsFor(item).map((action) => (
        <button
          key={action.id}
          type="button"
          disabled={Boolean(action.disabledReason)}
          title={action.disabledReason}
          onClick={() => action.onSelect?.()}
        >
          {action.label}
        </button>
      ))}
      {actions.dialog}
    </>
  );
}

describe("work inbox decisions that tell a customer", () => {
  beforeEach(() => {
    for (const fn of [push, refresh, execute]) fn.mockReset();
  });

  it("rejecting a submission asks for a reason and sends exactly what was written", async () => {
    execute.mockResolvedValue({ ok: true });
    render(<Harness item={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(execute).not.toHaveBeenCalled();

    // The same dialog and minimum length the submissions screen uses.
    fireEvent.click(screen.getByRole("button", { name: "Reject submission" }));
    expect(screen.getByText("Enter a reason of at least 10 characters.")).toBeInTheDocument();
    expect(execute).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Reason for the seller"), {
      target: { value: "The photographs are too small to assess" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reject submission" }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "reject",
          notes: "The photographs are too small to assess",
        }),
      ),
    );
    expect(JSON.stringify(execute.mock.calls)).not.toContain("Rejected from dashboard inbox");
  });

  it("declining a condition report asks for a reason before the buyer is told", async () => {
    execute.mockResolvedValue({ ok: true });
    const report: AdminWorkItem = {
      ...base,
      id: "condition_report:req_1",
      kind: "condition_report",
      title: "Condition report — Lot 12: Blue interior",
      subtitle: "Pending",
      actions: ["decline"],
    };
    render(<Harness item={report} />);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(screen.getByText("Decline the request for Lot 12: Blue interior?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Decline request" }));
    expect(execute).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Reason for declining"), {
      target: { value: "The lot has been withdrawn" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Decline request" }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        expect.objectContaining({ action: "decline", notes: "The lot has been withdrawn" }),
      ),
    );
  });

  it("rejecting a registration asks for a reason", async () => {
    execute.mockResolvedValue({ ok: true });
    const registration: AdminWorkItem = {
      ...base,
      id: "sale_registration:reg_1",
      kind: "sale_registration",
      saleId: "sale_1",
      title: "Registration pending — Spring Sale",
      subtitle: "A. Bidder",
      actions: ["approve_registration", "reject_registration"],
    };
    render(<Harness item={registration} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject registration" }));
    expect(screen.getByText("Reject A. Bidder's registration?")).toBeInTheDocument();
    // The menu item and the dialog's confirm share a name; the dialog's comes last.
    const confirmButton = () =>
      screen.getAllByRole("button", { name: "Reject registration" }).at(-1);
    fireEvent.click(confirmButton() as HTMLElement);
    expect(execute).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Reason"), {
      target: { value: "Identity could not be confirmed" },
    });
    fireEvent.click(confirmButton() as HTMLElement);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "reject_registration",
          saleId: "sale_1",
          registrationId: "reg_1",
          notes: "Identity could not be confirmed",
        }),
      ),
    );
  });
});

const heldItem = (
  over: Partial<NonNullable<AdminWorkItem["heldPayment"]>> = {},
): AdminWorkItem => ({
  ...base,
  id: "payment_manual_review:pay_1",
  kind: "payment_manual_review",
  domain: "finance",
  title: "Payment manual review — Lot 12: Blue interior",
  subtitle: "buyer@example.com · £12,000.00",
  actions: ["capture", "refund"],
  heldPayment: {
    lotTitle: "Blue interior",
    winner: "buyer@example.com",
    amount: "12000.00",
    refundableAmount: "7500.00",
    moneyHeld: true,
    manualReviewReason: "high_value",
    overOnlineLimit: false,
    ...over,
  },
});

describe("work inbox on a payment held for manual review", () => {
  beforeEach(() => execute.mockReset());

  it("confirms a release with the payments page's title, words and facts", async () => {
    execute.mockResolvedValue({ ok: true, data: undefined });
    render(<Harness item={heldItem()} />);

    fireEvent.click(screen.getByRole("button", { name: "Release for checkout" }));

    expect(screen.getByText("Release £12,000.00 for checkout?")).toBeInTheDocument();
    expect(screen.getByText(/the payment is taken now/)).toBeInTheDocument();
    for (const fact of ["Lot", "Winner", "Amount", "Hold"]) {
      expect(screen.getByText(fact)).toBeInTheDocument();
    }
    expect(screen.queryByText("Left to refund")).toBeNull();
    expect(screen.getByText("buyer@example.com")).toBeInTheDocument();
    expect(screen.getByText("Blue interior")).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Release for checkout" }).at(-1) as HTMLElement,
    );
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "payment_manual_review", action: "capture" }),
      ),
    );
  });

  it("confirms a refund with the amount left to refund, the winner and a reason field", () => {
    render(<Harness item={heldItem()} />);

    fireEvent.click(screen.getByRole("button", { name: "Refund £7,500.00" }));

    expect(screen.getByText("Refund £7,500.00 to buyer@example.com?")).toBeInTheDocument();
    expect(screen.getByText(/the lot does not settle/)).toBeInTheDocument();
    expect(screen.getByLabelText("Reason for the refund")).toBeInTheDocument();
    expect(screen.getByText("Left to refund")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refund £7,500.00" })).toBeInTheDocument();
  });

  it("disables release with the page's reason and links a transfer above the online limit", () => {
    render(<Harness item={heldItem({ overOnlineLimit: true })} />);

    const release = screen.getByRole("button", { name: "Release for checkout" });
    expect(release).toBeDisabled();
    expect(release).toHaveAttribute("title", OVER_ONLINE_LIMIT_RELEASE_BLOCKED);
    expect(screen.getByRole("button", { name: "Record bank transfer" })).toBeInTheDocument();
  });

  it("disables refund when nothing was taken", () => {
    render(<Harness item={heldItem({ moneyHeld: false, refundableAmount: "0.00" })} />);

    expect(screen.getByRole("button", { name: "Refund £0.00" })).toHaveAttribute(
      "title",
      NOTHING_TO_REFUND,
    );
  });

  it("keeps the failure in the dialog when the payment has already left review", async () => {
    execute.mockResolvedValue({ ok: false, error: "Payment is not in manual review" });
    render(<Harness item={heldItem()} />);

    fireEvent.click(screen.getByRole("button", { name: "Release for checkout" }));
    fireEvent.click(
      screen.getAllByRole("button", { name: "Release for checkout" }).at(-1) as HTMLElement,
    );

    expect(await screen.findByText("Payment is not in manual review")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("work inbox idempotency keys", () => {
  beforeEach(() => execute.mockReset());

  const confirmButton = () =>
    screen.getAllByRole("button", { name: "Release for checkout" }).at(-1) as HTMLElement;
  const keysSent = () =>
    execute.mock.calls.map((call) => (call[0] as { idempotencyKey?: string }).idempotencyKey);

  it("repeats one key within a dialog and makes a new one when it is reopened", async () => {
    execute.mockResolvedValue({ ok: false, error: "Try again" });
    render(<Harness item={heldItem()} />);

    fireEvent.click(screen.getByRole("button", { name: "Release for checkout" }));
    fireEvent.click(confirmButton());
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1));
    await screen.findByText("Try again");
    fireEvent.click(confirmButton());
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).not.toBeDisabled());

    const [first, second] = keysSent();
    expect(first).toBeTruthy();
    expect(second).toBe(first);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(
      screen.getAllByRole("button", { name: "Release for checkout" })[0] as HTMLElement,
    );
    fireEvent.click(confirmButton());
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(3));
    expect(keysSent()[2]).not.toBe(first);
  });

  it("sends a key with a refund of a blocked capture as well", async () => {
    execute.mockResolvedValue({ ok: false, error: "Try again" });
    render(
      <Harness
        item={{
          ...base,
          id: "payment_capture_blocked:pay_2",
          kind: "payment_capture_blocked",
          title: "Blocked capture",
          subtitle: "buyer@example.com · £300.00",
          actions: ["reinstate_payment", "refund"],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Refund payment" }));
    fireEvent.change(screen.getByLabelText("Reason for the refund"), {
      target: { value: "Buyer paid twice, refunding the duplicate." },
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Refund payment" }).at(-1) as HTMLElement,
    );

    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1));
    expect(keysSent()[0]).toBeTruthy();
  });
});

describe("work inbox on money taken for a payment a buyer default cancelled", () => {
  const blocked: AdminWorkItem = {
    ...base,
    id: "payment_capture_blocked:pay-1",
    kind: "payment_capture_blocked",
    domain: "finance",
    title: "Payment taken on a closed payment",
    href: "/admin/payments/pay-1",
    actions: ["reinstate_payment", "refund"],
    severity: "critical",
  };

  it("offers Re-invoice, which opens the lot's Buyer default card", () => {
    render(<Harness item={{ ...blocked, reinvoiceHref: "/admin/lots/lot-1" }} />);
    expect(screen.getByRole("button", { name: "Re-invoice" })).toBeInTheDocument();
  });

  it("offers nothing extra for a payment no default cancelled", () => {
    render(<Harness item={blocked} />);
    expect(screen.queryByRole("button", { name: "Re-invoice" })).not.toBeInTheDocument();
  });
});
