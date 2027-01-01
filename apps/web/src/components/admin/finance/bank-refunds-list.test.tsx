import type {
  ApproveBankRefundInput,
  CorrectBankSourceInput,
  RecordBankSourceInput,
  RequestBankRefundInput,
  WithdrawBankRefundInput,
} from "@/lib/actions/admin/admin-bank-refunds";
import {
  APPROVED,
  ELIGIBLE,
  FIXTURE_ACCOUNT_NUMBER,
  OWN_REQUEST,
  OWN_SOURCE,
  WAITING,
  WITHDRAWN,
} from "@/lib/admin/finance/bank-refunds.fixtures";
import { BANK_REFUND_COPY } from "@/lib/admin/finance/bank-refunds.vm";
import type { ActionResult } from "@/lib/forms/form-result";
import { pinClock } from "@/test/pin-clock";
import { StaffProductProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BankRefundActions } from "./bank-refund-actions";
import { BankRefundRequestDialog } from "./bank-refund-request-dialog";
import { BankRefundsList } from "./bank-refunds-list";
import { BankSourceDialog } from "./bank-source-dialog";

const MASK = { sortCode: "123456", accountLast4: "5678" };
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
  withdrawBankRefundResultAction: vi.fn(),
  recordBankSourceResultAction: vi.fn(),
  correctBankSourceResultAction: vi.fn(),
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
    withdraw: vi.fn(async () => ({ ok: true as const, data: WITHDRAWN })),
    recordSource: vi.fn(async () => ({
      ok: true as const,
      data: {
        paymentId: ELIGIBLE.paymentId,
        destination: MASK,
        result: "recorded" as const,
      },
    })),
    correctSource: vi.fn(async () => ({
      ok: true as const,
      data: {
        paymentId: ELIGIBLE.paymentId,
        destination: MASK,
        result: "superseded" as const,
      },
    })),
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

pinClock("2026-12-15T12:00:00Z");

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

  it("lets Approve be pressed again after a 429, and a refusal still switches it off", async () => {
    const approve = vi
      .fn()
      .mockResolvedValueOnce({ ok: false as const, error: "Slow down", status: 429 })
      .mockResolvedValueOnce({ ok: true as const, data: APPROVED });
    render(
      wrap(
        <BankRefundsList
          {...props([WAITING])}
          actions={actions({ approve })}
          startWithApprove={{ refund: WAITING, failure: null }}
        />,
      ),
    );
    const confirm = screen.getByRole("button", { name: "Approve £4,500.00" });
    fireEvent.click(confirm);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(BANK_REFUND_COPY.rateLimited);
    expect(alert.textContent).not.toContain("Slow down");
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Approve £4,500.00" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Approve £4,500.00" }));
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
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

  it("starts no request itself and carries no status pill that repeats the tab", () => {
    render(wrap(<BankRefundsList {...props([WAITING])} actions={actions()} />));
    expect(screen.queryByRole("button", { name: "Request bank refund" })).toBeNull();
    expect(screen.queryByLabelText(/Payment ID/)).toBeNull();
    // "Waiting for approval" is the active tab's name; no row repeats it as a pill.
    expect(screen.getAllByText("Waiting for approval")).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /LAX-BID-CN-0412/ })[0]?.getAttribute("href")).toBe(
      `/admin/finance/bank-refunds/${WAITING.id}`,
    );
  });

  it("shows who recorded the account on the approve screen", () => {
    render(
      wrap(
        <BankRefundsList
          {...props([WAITING])}
          actions={actions()}
          startWithApprove={{ refund: WAITING, failure: null }}
        />,
      ),
    );
    expect(screen.getByText("Account recorded by")).toBeTruthy();
    expect(screen.getByText(/Chloe Martin, Mon 21 Dec, 09:40 GMT/)).toBeTruthy();
  });

  it("says why the person who recorded the account cannot approve", () => {
    render(wrap(<BankRefundsList {...props([OWN_SOURCE])} actions={actions()} />));
    expect(
      screen.getAllByText(/You recorded the account this refund goes to/).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("withdraws a request with a reason, one key per dialog open, and refreshes", async () => {
    const withdraw = vi.fn(async (_input: WithdrawBankRefundInput) => ({
      ok: true as const,
      data: WITHDRAWN,
    }));
    render(wrap(<BankRefundsList {...props([WAITING])} actions={actions({ withdraw })} />));
    fireEvent.click(screen.getAllByRole("button", { name: "Withdraw" })[0] as HTMLElement);
    expect(screen.getByText("Withdraw this bank refund request?")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Why it is being withdrawn/), {
      target: { value: "Asked on the wrong payment." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Withdraw request" }));
    await waitFor(() => expect(withdraw).toHaveBeenCalledTimes(1));
    expect(withdraw.mock.calls[0]?.[0]).toMatchObject({
      refundId: WAITING.id,
      reason: "Asked on the wrong payment.",
    });
    expect(withdraw.mock.calls[0]?.[0].idempotencyKey.length).toBeGreaterThanOrEqual(8);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("offers withdraw as a quiet action on a request, and not at all once it is approved", () => {
    render(wrap(<BankRefundsList {...props([WAITING])} actions={actions()} />));
    const quiet = screen.getAllByRole("button", { name: "Withdraw" })[0] as HTMLElement;
    expect(quiet.className).not.toMatch(/danger|red/);
    cleanup();
    render(
      wrap(<BankRefundsList {...props([APPROVED], { status: "approved" })} actions={actions()} />),
    );
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    expect(
      screen.getAllByText(/Waiting to be paid and recorded|Record in Books/).length,
    ).toBeGreaterThan(0);
  });

  it("turns Approve off after a final refusal, and leaves it on for a failure that may pass", async () => {
    const sentence = "Someone else has already approved this refund.";
    const approve = vi
      .fn()
      .mockResolvedValueOnce({ ok: false as const, error: "Try again shortly.", status: 503 })
      .mockResolvedValueOnce({ ok: false as const, error: sentence, status: 409 });
    render(wrap(<BankRefundsList {...props([WAITING])} actions={actions({ approve })} />));
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0] as HTMLElement);
    const confirm = () => screen.getByRole("button", { name: "Approve £4,500.00" });
    fireEvent.click(confirm());
    await screen.findByText("Try again shortly.");
    expect((confirm() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm());
    await screen.findByText(sentence);
    expect((confirm() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(confirm());
    expect(approve).toHaveBeenCalledTimes(2);
  });

  it("notes a withdrawn request and offers it no action", () => {
    render(
      wrap(
        <BankRefundsList {...props([WITHDRAWN], { status: "withdrawn" })} actions={actions()} />,
      ),
    );
    expect(screen.getAllByText(/Withdrawn by Asha Patel/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });

  it("requests a refund from a payment: the destination is locked and there is no account field", async () => {
    const request = vi.fn(async (_input: RequestBankRefundInput) => ({
      ok: true as const,
      data: WAITING,
    }));
    const lookUp = vi.fn(async (_paymentId: string) => ({ ok: true as const, data: ELIGIBLE }));
    render(
      wrap(
        <BankRefundRequestDialog
          payment={{ id: ELIGIBLE.paymentId, title: "Golden Hour · Ada Lovelace · £4,500.00" }}
          onOpenChange={vi.fn()}
          actions={actions({ request, lookUp })}
        />,
      ),
    );
    // Opened from the payment: it reads that payment itself, with no ID to paste.
    expect(screen.queryByLabelText(/Payment ID/)).toBeNull();
    expect(screen.queryByLabelText(/sort code|account number/i)).toBeNull();
    expect(await screen.findByText("12-34-56 · ending 5678")).toBeTruthy();
    expect(lookUp).toHaveBeenCalledWith(ELIGIBLE.paymentId);
    expect(screen.getByText("Chloe Martin")).toBeTruthy();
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

  it("will not request a payment that cannot be refunded by bank, and says why", async () => {
    const lookUp = vi.fn(async () => ({
      ok: true as const,
      data: {
        ...ELIGIBLE,
        destination: null,
        creditNotes: [],
        refusal:
          "Only a payment made by bank transfer can be refunded this way. A card payment goes back to the card.",
      },
    }));
    render(
      wrap(
        <BankRefundRequestDialog
          payment={{ id: ELIGIBLE.paymentId, title: "A card payment" }}
          onOpenChange={vi.fn()}
          actions={actions({ lookUp })}
        />,
      ),
    );
    expect(await screen.findByText(/A card payment goes back to the card/)).toBeTruthy();
    expect(screen.queryByText(/Refund to/)).toBeNull();
    expect(screen.getByRole("button", { name: "Request bank refund" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("records a sending account once, sends the number to the action, and drops it from the page", async () => {
    const recordSource = vi.fn(async (_input: RecordBankSourceInput) => ({
      ok: true as const,
      data: {
        paymentId: ELIGIBLE.paymentId,
        destination: MASK,
        result: "recorded" as const,
      },
    }));
    const lookUp = vi.fn(async () => ({
      ok: true as const,
      data: { ...ELIGIBLE, destination: null, sourceRecordedBy: null },
    }));
    const onOpenChange = vi.fn();
    render(
      wrap(
        <BankSourceDialog
          payment={{ id: ELIGIBLE.paymentId, title: "Golden Hour" }}
          onOpenChange={onOpenChange}
          actions={actions({ recordSource, lookUp })}
        />,
      ),
    );
    expect(await screen.findByText("Record the account this payment came from")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Record sending account" });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText(/Sort code/), { target: { value: "12-34-56" } });
    fireEvent.change(screen.getByLabelText(/Account number/), {
      target: { value: FIXTURE_ACCOUNT_NUMBER },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record sending account" }));
    await waitFor(() => expect(recordSource).toHaveBeenCalledTimes(1));
    expect(recordSource.mock.calls[0]?.[0]).toMatchObject({
      paymentId: ELIGIBLE.paymentId,
      sortCode: "12-34-56",
      accountNumber: FIXTURE_ACCOUNT_NUMBER,
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(refresh).toHaveBeenCalled();
    expect((screen.getByLabelText(/Account number/) as HTMLInputElement).value).toBe("");
  });

  it("corrects an account already on record with a reason, and shows only its mask", async () => {
    const correctSource = vi.fn(async (_input: CorrectBankSourceInput) => ({
      ok: true as const,
      data: {
        paymentId: ELIGIBLE.paymentId,
        destination: MASK,
        result: "superseded" as const,
      },
    }));
    render(
      wrap(
        <BankSourceDialog
          payment={{ id: ELIGIBLE.paymentId, title: "Golden Hour" }}
          onOpenChange={vi.fn()}
          actions={actions({ correctSource })}
        />,
      ),
    );
    expect(await screen.findByText("Correct the sending account")).toBeTruthy();
    expect(screen.getByText("12-34-56 · ending 5678")).toBeTruthy();
    expect(document.body.textContent).not.toContain(FIXTURE_ACCOUNT_NUMBER);
    fireEvent.change(screen.getByLabelText(/Sort code/), { target: { value: "654321" } });
    fireEvent.change(screen.getByLabelText(/Account number/), { target: { value: "11223344" } });
    fireEvent.change(screen.getByLabelText(/Why it is being corrected/), {
      target: { value: "Typed the wrong digits." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Correct sending account" }));
    await waitFor(() => expect(correctSource).toHaveBeenCalledTimes(1));
    expect(correctSource.mock.calls[0]?.[0]).toMatchObject({
      sortCode: "654321",
      accountNumber: "11223344",
      reason: "Typed the wrong digits.",
    });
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
