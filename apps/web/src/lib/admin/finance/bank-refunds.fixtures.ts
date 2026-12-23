import type { DirectBankRefundDto, EligibleBankRefundDto } from "@auction/validators";

/** Fixture data only. The full account number of the fixture account is never in any DTO. */
export const FIXTURE_ACCOUNT_NUMBER = "12345678";

const base = {
  paymentId: "6f1c2d3e-0000-4000-8000-000000000001",
  creditNoteDocumentId: "6f1c2d3e-0000-4000-8000-000000000002",
  creditNoteReference: "LAX-BID-CN-0412",
  amountPence: 4_500_00,
  reason: "Buyer paid by bank after the invoice was credited.",
  destination: { sortCode: "123456", accountLast4: "5678" },
  sourceRecordedBy: { id: "staff-chloe", name: "Chloe Martin" },
  sourceRecordedAt: "2026-12-21T09:40:00.000Z",
  requestedBy: { id: "staff-asha", name: "Asha Patel" },
  requestedAt: "2026-12-22T10:15:00.000Z",
  approvedBy: null,
  approvedAt: null,
  paidOn: null,
  recordedAt: null,
  withdrawnBy: null,
  withdrawnAt: null,
  books: null,
  canApprove: true,
  canRecord: false,
  canWithdraw: true,
  approveRefusal: null,
} satisfies Omit<DirectBankRefundDto, "id" | "status">;

export const WAITING: DirectBankRefundDto = {
  ...base,
  id: "6f1c2d3e-0000-4000-8000-0000000000a1",
  status: "requested",
};

/** The signed-in person asked for this one: they are told why they cannot approve it. */
export const OWN_REQUEST: DirectBankRefundDto = {
  ...base,
  id: "6f1c2d3e-0000-4000-8000-0000000000a2",
  creditNoteReference: "LAX-BID-CN-0418",
  amountPence: 1_250_00,
  reason: "Duplicate payment for the same lot.",
  status: "requested",
  canApprove: false,
  approveRefusal: "You asked for this refund, so a different member of staff must approve it.",
};

export const APPROVED: DirectBankRefundDto = {
  ...base,
  id: "6f1c2d3e-0000-4000-8000-0000000000a3",
  creditNoteReference: "LAX-BID-CN-0409",
  amountPence: 800_00,
  status: "approved",
  approvedBy: { id: "staff-ben", name: "Ben Okafor" },
  approvedAt: "2026-12-22T14:00:00.000Z",
  canApprove: false,
  canRecord: true,
  canWithdraw: false,
};

export const RECORDED: DirectBankRefundDto = {
  ...APPROVED,
  id: "6f1c2d3e-0000-4000-8000-0000000000a4",
  creditNoteReference: "LAX-BID-CN-0401",
  amountPence: 2_100_00,
  status: "recorded",
  paidOn: "2026-12-21",
  recordedAt: "2026-12-21T16:30:00.000Z",
  canRecord: false,
  canWithdraw: false,
  books: { outcome: "refunded", rehearsal: true, message: "Recorded in Books (rehearsal)." },
};

/** The signed-in person named the sending account, so they cannot approve a refund to it. */
export const OWN_SOURCE: DirectBankRefundDto = {
  ...base,
  id: "6f1c2d3e-0000-4000-8000-0000000000a5",
  creditNoteReference: "LAX-BID-CN-0421",
  amountPence: 640_00,
  status: "requested",
  canApprove: false,
  approveRefusal:
    "You recorded the account this refund goes to, so a different member of staff must approve it.",
};

export const WITHDRAWN: DirectBankRefundDto = {
  ...base,
  id: "6f1c2d3e-0000-4000-8000-0000000000a6",
  creditNoteReference: "LAX-BID-CN-0405",
  amountPence: 300_00,
  status: "withdrawn",
  withdrawnBy: { id: "staff-asha", name: "Asha Patel" },
  withdrawnAt: "2026-12-22T11:00:00.000Z",
  canApprove: false,
  canWithdraw: false,
};

export const ELIGIBLE: EligibleBankRefundDto = {
  paymentId: base.paymentId,
  destination: base.destination,
  sourceRecordedBy: base.sourceRecordedBy,
  paymentRefundablePence: 4_500_00,
  creditNotes: [
    {
      documentId: base.creditNoteDocumentId,
      reference: "LAX-BID-CN-0412",
      grossPence: 4_500_00,
      refundablePence: 4_500_00,
      state: "issued",
      requestable: true,
      refusal: null,
    },
  ],
  refusal: null,
};
