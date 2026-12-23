import type {
  ApproveBankRefundInput,
  RequestBankRefundInput,
} from "@/lib/actions/admin/admin-bank-refunds";
import {
  APPROVED,
  ELIGIBLE,
  FIXTURE_ACCOUNT_NUMBER,
  OWN_REQUEST,
  WAITING,
} from "@/lib/admin/finance/bank-refunds.fixtures";
import type { ActionResult } from "@/lib/forms/form-result";
import { StaffProductProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BankRefundActions } from "./bank-refund-dialogs";
import { BankRefundsList } from "./bank-refunds-list";

const refresh = vi.fn();
const handle = vi.fn((_result: unknown, _what: string) => false);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/finance/bank-refunds",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/step-up/staff-step-up.client", () => ({
  useAdminStepUp: () => ({ handle, dialog: null }),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/actions/admin/admin-bank-refunds", () => ({
  approveBankRefundResultAction: vi.fn(),
  lookUpBankRefundResultAction: vi.fn(),
  recordBankRefundResultAction: vi.fn(),
  requestBankRefundResultAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const wrap = (node: ReactNode) => (
  <StaffProductProvider product="bid">
    <StaffTooltipProvider>{node}</StaffTooltipProvider>
  </StaffProductProvider>
);

function actions(over: Partial<BankRefundActions> = {}): BankRefundActions {
  const refused = async (): Promise<ActionResult<never>> => ({ ok: false, error: "no" });
  return {
    lookUp: vi.fn(async () => ({ ok: true as const, data: ELIGIBLE })),
    request: vi.fn(async () => ({ ok: true as const, data: WAITING })),
    approve: vi.fn(async () => ({ ok: true as const, data: APPROVED })),
    record: vi.fn(refused),
    ...over,
  };
}

const props = (refunds: (typeof WAITING)[], over = {}) => ({
  search: {},
  status: "requested" as const,
  refunds,
  canAct: true,
  loadError: null,
  ...over,
});

describe("BankRefundsList", () => {
  it("shows only the masked account, never the full number", () => {
    render(wrap(<BankRefundsList {...props([WAITING, OWN_REQUEST])} actions={actions()} />));
    expect(screen.getAllByText("12-34-56 · ending 5678").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain(FIXTURE_ACCOUNT_NUMBER);
  });

  it("says why the person who asked cannot approve, and offers no approve button for it", () => {
    render(wrap(<BankRefundsList {...props([OWN_REQUEST])} actions={actions()} />));
    expect(
      screen.getAllByText(
        "You asked for this refund, so a different member of staff must approve it.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("explains the page in its empty state", () => {
    render(wrap(<BankRefundsList {...props([])} actions={actions()} />));
    expect(screen.getByText("No bank refunds are waiting for approval")).toBeTruthy();
  });

  it("approves with one idempotency key per dialog open, and refreshes", async () => {
    const approve = vi.fn(async (_input: ApproveBankRefundInput) => ({
      ok: true as const,
      data: APPROVED,
    }));
    render(wrap(<BankRefundsList {...props([WAITING])} actions={actions({ approve })} />));
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0] as HTMLElement);
    expect(screen.getByText("Approve a bank refund of £4,500.00?")).toBeTruthy();
    expect(screen.getAllByText("Asha Patel").length).toBeGreaterThan(1);
    const confirm = screen.getByRole("button", { name: "Approve £4,500.00" });
    fireEvent.click(confirm);
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    const first = approve.mock.calls[0]?.[0];
    expect(first?.refundId).toBe(WAITING.id);
    expect(first?.idempotencyKey.length ?? 0).toBeGreaterThanOrEqual(8);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("keeps the API's refusal in the dialog when the same person is refused", async () => {
    const sentence = "You asked for this refund, so a different member of staff must approve it.";
    const approve = vi.fn(async () => ({
      ok: false as const,
      error: sentence,
      status: 403,
      errorCode: "approver_is_requester",
    }));
    render(
      wrap(
        <BankRefundsList
          {...props([WAITING])}
          actions={actions({ approve })}
          startWithApprove={{ refund: WAITING, failure: null }}
        />,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Approve £4,500.00" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(sentence);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("hands over to the step-up dialog when the API asks for a recent sign-in", async () => {
    handle.mockReturnValueOnce(true);
    const approve = vi.fn(async () => ({
      ok: false as const,
      error: "Confirm it's you",
      status: 401,
    }));
    render(wrap(<BankRefundsList {...props([WAITING])} actions={actions({ approve })} />));
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Approve £4,500.00" }));
    await waitFor(() => expect(handle).toHaveBeenCalled());
    expect(handle.mock.calls[0]?.[1]).toBe("approve a bank refund");
  });

  it("requests a refund with the locked destination and no account field", async () => {
    const request = vi.fn(async (_input: RequestBankRefundInput) => ({
      ok: true as const,
      data: WAITING,
    }));
    const act = actions({ request });
    render(wrap(<BankRefundsList {...props([])} actions={act} />));
    fireEvent.click(screen.getByRole("button", { name: "Request bank refund" }));
    expect(screen.queryByLabelText(/sort code|account number/i)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Payment ID/), {
      target: { value: ELIGIBLE.paymentId },
    });
    fireEvent.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByText("12-34-56 · ending 5678")).toBeTruthy();
    expect(
      screen.getByText("This is the account the money came from. It cannot be changed here."),
    ).toBeTruthy();
    // The destination is text, not an input.
    expect(screen.queryByDisplayValue("12-34-56 · ending 5678")).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Reason/), {
      target: { value: "Buyer paid by bank after the credit note." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Request £4,500.00 refund" }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      paymentId: ELIGIBLE.paymentId,
      creditNoteDocumentId: ELIGIBLE.creditNotes[0]?.documentId,
      amountPence: 4_500_00,
    });
    expect(Object.keys(request.mock.calls[0]?.[0] ?? {}).sort()).toEqual([
      "amountPence",
      "creditNoteDocumentId",
      "idempotencyKey",
      "paymentId",
      "reason",
    ]);
  });

  it("will not request a payment with no account on record", async () => {
    const lookUp = vi.fn(async () => ({
      ok: true as const,
      data: {
        ...ELIGIBLE,
        destination: null,
        creditNotes: [],
        refusal:
          "No sending account is on record for this payment, so it cannot be refunded by bank.",
      },
    }));
    render(wrap(<BankRefundsList {...props([])} actions={actions({ lookUp })} />));
    fireEvent.click(screen.getByRole("button", { name: "Request bank refund" }));
    fireEvent.change(screen.getByLabelText(/Payment ID/), {
      target: { value: ELIGIBLE.paymentId },
    });
    fireEvent.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByText(/No sending account is on record/)).toBeTruthy();
    expect(screen.queryByText(/Refund to/)).toBeNull();
  });

  it("records the day paid for an approved refund", async () => {
    const record = vi.fn(async () => ({ ok: true as const, data: APPROVED }));
    render(
      wrap(
        <BankRefundsList
          {...props([APPROVED], { status: "approved" })}
          actions={actions({ record })}
        />,
      ),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Record in Books" })[0] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Record £800.00" }));
    expect(await screen.findByText("Enter the day the refund left the bank.")).toBeTruthy();
    expect(record).not.toHaveBeenCalled();
  });
});
