import { buildListHref } from "@/lib/admin/admin-list-params";
import {
  type DataView as StaffDataView,
  type StatusPresentation,
  type TimelineEvent,
  formatStaffDateTime,
  formatStaffMoney,
} from "@auction/staff-ui";
import {
  DIRECT_BANK_REFUND_STATUSES,
  type DirectBankRefundDetailDto,
  type DirectBankRefundDto,
  type DirectBankRefundStatusDto,
  type EligibleBankRefundDto,
  type MaskedBankAccount,
} from "@auction/validators";

export const BANK_REFUNDS_PATH = "/admin/finance/bank-refunds";

/** The record page of one bank refund. */
export function bankRefundHref(id: string): string {
  return `${BANK_REFUNDS_PATH}/${encodeURIComponent(id)}`;
}

export const BANK_REFUNDS_DESCRIPTION =
  "Money paid back by bank to the account it came from. One person asks, a different person approves, then it is recorded in Books.";

export type BankRefundsSearch = Record<string, string | string[] | undefined>;

/** Where a person lands: the refunds waiting for a second person. */
export const DEFAULT_BANK_REFUND_STATUS: DirectBankRefundStatusDto = "requested";

const TAB_LABELS: Readonly<Record<DirectBankRefundStatusDto, string>> = {
  requested: "Waiting for approval",
  approved: "Approved, to pay",
  recorded: "Recorded in Books",
  withdrawn: "Withdrawn",
};

export function activeBankRefundStatus(search: BankRefundsSearch): DirectBankRefundStatusDto {
  const raw = typeof search.status === "string" ? search.status : "";
  return (DIRECT_BANK_REFUND_STATUSES as readonly string[]).includes(raw)
    ? (raw as DirectBankRefundStatusDto)
    : DEFAULT_BANK_REFUND_STATUS;
}

export function bankRefundsHref(
  search: Record<string, string>,
  patch: { status?: DirectBankRefundStatusDto | null },
): string {
  return buildListHref(BANK_REFUNDS_PATH, search, patch);
}

export function bankRefundTabs(search: Record<string, string>): StaffDataView[] {
  return DIRECT_BANK_REFUND_STATUSES.map((status) => ({
    id: status,
    label: TAB_LABELS[status],
    href: bankRefundsHref(search, {
      status: status === DEFAULT_BANK_REFUND_STATUS ? null : status,
    }),
  }));
}

const STATUS_PRESENTATION: Readonly<Record<DirectBankRefundStatusDto, StatusPresentation>> = {
  requested: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved, to pay", tone: "info" },
  recorded: { label: "Recorded", tone: "success" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export function bankRefundStatus(status: DirectBankRefundStatusDto): StatusPresentation {
  return STATUS_PRESENTATION[status];
}

/** "12-34-56 · ending 5678": the only way an account is ever shown. */
export function destinationLabel(account: MaskedBankAccount): string {
  const code = account.sortCode.replace(/\D/g, "");
  const sort =
    code.length === 6 ? `${code.slice(0, 2)}-${code.slice(2, 4)}-${code.slice(4)}` : code;
  return `${sort} · ending ${account.accountLast4}`;
}

export const BANK_REFUND_EMPTY_COPY: Readonly<
  Record<DirectBankRefundStatusDto, { title: string; description: string }>
> = {
  requested: {
    title: "No bank refunds are waiting for approval",
    description:
      "To ask for one, open the payment in Payments and choose Request bank refund. It then appears here for a different member of staff to approve. Refunds go only to the account the money came from.",
  },
  approved: {
    title: "Nothing is waiting to be recorded",
    description:
      "Once a refund is approved and paid from the bank, record the day it was paid so it reaches Books.",
  },
  recorded: {
    title: "No bank refunds have been recorded yet",
    description: "Refunds recorded in Books appear here with what Books answered.",
  },
  withdrawn: {
    title: "No requests have been withdrawn",
    description: "A request taken back before it was paid appears here, with who withdrew it.",
  },
};

export const BANK_REFUND_COPY = {
  requestLabel: "Request bank refund",
  requestTitle: "Request a bank refund",
  requestDescription:
    "The refund goes to the account the money came from. A different member of staff approves it before it is paid.",
  lookingUp: "Checking what this payment can give back…",
  amountLabel: "Amount to refund",
  reasonLabel: "Reason",
  reasonHelp: "Kept in the audit trail for the person who approves it.",
  reasonPlaceholder: "Why this payment is being refunded by bank",
  destinationNote: "This is the account the money came from. It cannot be changed here.",
  recordedByLabel: "Account recorded by",
  paymentLeftLabel: "Left on the payment to refund",
  noCreditNotes: "This payment has no credit note that a bank refund can go against.",
  requestSuccess: "Bank refund requested. A different member of staff must approve it.",
  approveSuccess: "Bank refund approved. Pay it from the bank, then record the day it was paid.",
  recordSuccess: "Bank refund recorded. It will reach Books shortly.",
  withdrawLabel: "Withdraw",
  withdrawConfirmLabel: "Withdraw request",
  withdrawTitle: "Withdraw this bank refund request?",
  withdrawDescription:
    "Nothing is paid. The credit note is free to be asked for again. This is kept in the audit trail. Once a request is approved it cannot be withdrawn, because the money may already have left the bank.",
  withdrawReasonLabel: "Why it is being withdrawn",
  withdrawReasonHelp: "Kept in the audit trail with your name.",
  withdrawSuccess: "Request withdrawn. Its credit note can be asked for again.",
  failureTitle: "Nothing was changed",
  rateLimited: "Too many attempts. Wait a minute, then approve again.",
  recordTitle: "Record the bank refund",
  recordDescription:
    "Record this once the money has left the bank. It is then recorded in Books against the credit note.",
  paidOnLabel: "Day paid",
  paidOnMissing: "Enter the day the refund left the bank.",
} as const;

export const BANK_SOURCE_COPY = {
  recordLabel: "Record sending account",
  correctLabel: "Correct sending account",
  recordTitle: "Record the account this payment came from",
  correctTitle: "Correct the sending account",
  recordDescription:
    "A bank refund goes only to this account. Enter it exactly as it appears on the bank statement. It is stored encrypted and shown as the sort code and last four digits only.",
  correctDescription:
    "Adds a corrected record. The earlier one stays in the history. A correction is not possible while a bank refund request is waiting on this payment: withdraw it first.",
  sortCodeLabel: "Sort code",
  sortCodeHelp: "Six digits, for example 12-34-56.",
  accountNumberLabel: "Account number",
  accountNumberHelp: "Eight digits. It is not shown again once saved.",
  onRecordLabel: "On record",
  reasonLabel: "Why it is being corrected",
  reasonHelp: "Kept in the audit trail with your name.",
  recordedSuccess: "Sending account recorded.",
  unchangedSuccess: "That sending account was already on record.",
  correctedSuccess: "Sending account corrected. The earlier record is kept in the history.",
  invalid: "Enter a six-digit sort code and an eight-digit account number.",
  failureTitle: "Nothing was changed",
} as const;

export function requestFacts(
  creditNote: EligibleBankRefundDto["creditNotes"][number],
  destination: MaskedBankAccount,
): { label: string; value: string; numeric?: boolean }[] {
  return [
    { label: "Refund to", value: destinationLabel(destination) },
    { label: "Credit note", value: creditNote.reference },
    {
      label: "Can still be refunded",
      value: formatStaffMoney(creditNote.refundablePence),
      numeric: true,
    },
  ];
}

export function approveTitle(refund: DirectBankRefundDto): string {
  return `Approve a bank refund of ${formatStaffMoney(refund.amountPence)}?`;
}

export function approveFacts(
  refund: DirectBankRefundDto,
): { label: string; value: string; numeric?: boolean }[] {
  return [
    { label: "Amount", value: formatStaffMoney(refund.amountPence), numeric: true },
    { label: "Refund to", value: destinationLabel(refund.destination) },
    { label: "Credit note", value: refund.creditNoteReference },
    { label: "Asked by", value: refund.requestedBy.name },
    {
      label: BANK_REFUND_COPY.recordedByLabel,
      value: `${refund.sourceRecordedBy.name}, ${formatSourceDay(refund.sourceRecordedAt)}`,
    },
    { label: "Reason", value: refund.reason },
  ];
}

/** When an account was recorded, in the one date style staff read everywhere: "Mon 21 Dec, 14:02 GMT". */
export function formatSourceDay(iso: string): string {
  return formatStaffDateTime(iso);
}

/** The message a row's panel shows when the signed-in person asked for it themselves. */
export function ownRequestNotice(refund: DirectBankRefundDto): string | null {
  return refund.status === "requested" && !refund.canApprove ? refund.approveRefusal : null;
}

const AUDIT_TITLES: Readonly<Record<DirectBankRefundDetailDto["audit"][number]["action"], string>> =
  {
    requested: "Refund requested",
    approved: "Refund approved",
    withdrawn: "Request withdrawn",
    refused: "Refused",
    recorded_in_books: "Marked paid and recorded",
    books_refunded: "Refunded in Books",
    books_rejected: "Books did not accept the refund",
    source_recorded: "Sending account recorded",
    source_superseded: "Sending account corrected",
  };

/** The refund's audit trail as timeline events, oldest first; a refusal carries its sentence. */
export function bankRefundTimeline(refund: DirectBankRefundDetailDto): TimelineEvent[] {
  return refund.audit.map((entry) => ({
    id: String(entry.id),
    title: AUDIT_TITLES[entry.action],
    at: entry.occurredAt,
    actor: entry.actor?.name ?? "System",
    ...(entry.message ? { detail: entry.message } : {}),
    tone:
      entry.action === "refused" || entry.action === "books_rejected"
        ? ("danger" as const)
        : entry.action === "books_refunded"
          ? ("success" as const)
          : ("neutral" as const),
  }));
}

/**
 * Whether the API's answer to an approve is final: a refusal the record gave (not the same person,
 * someone else approved, no longer waiting) cannot change by asking again. A 429 (rate limited) and
 * a 408 pass with the wait, and a network or server failure has no status: those leave Approve on.
 */
export function isFinalRefusal(status: number | undefined): boolean {
  return (
    typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429
  );
}

/** The sentence an approve failure shows: the API's own, except a 429, which names the wait. */
export function approveFailureMessage(result: { error: string; status?: number }): string {
  return result.status === 429 ? BANK_REFUND_COPY.rateLimited : result.error;
}
