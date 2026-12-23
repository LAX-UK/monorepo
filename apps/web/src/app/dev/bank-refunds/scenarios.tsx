"use client";

import type { BankRefundActions } from "@/components/admin/finance/bank-refund-actions";
import {
  BankRefundsList,
  type BankRefundsListProps,
} from "@/components/admin/finance/bank-refunds-list";
import {
  PaymentsStaffList,
  type PaymentsStaffListProps,
} from "@/components/admin/payments/payments-staff-list";
import { ExportJobsProvider } from "@/components/exports/export-jobs-provider";
import {
  APPROVED,
  ELIGIBLE,
  OWN_REQUEST,
  OWN_SOURCE,
  RECORDED,
  WAITING,
  WITHDRAWN,
} from "@/lib/admin/finance/bank-refunds.fixtures";
import type { PaymentsStaffRow } from "@/lib/admin/finance/payments-staff-list.vm";
import { ViewerCapabilitiesProvider } from "@/lib/auth/capabilities";
import { StaffProductProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { normalizeStaffRoles } from "@auction/types";
import type { ReactNode } from "react";

const FALLBACK = { sortCode: "123456", accountLast4: "5678" };

/** Stand-ins for the server actions: every call answers on the page, nothing reaches the API. */
const ACTIONS: BankRefundActions = {
  lookUp: async () => ({ ok: true, data: ELIGIBLE }),
  request: async () => ({ ok: true, data: WAITING }),
  withdraw: async () => ({ ok: true, data: WITHDRAWN }),
  recordSource: async () => ({
    ok: true,
    data: {
      paymentId: ELIGIBLE.paymentId,
      destination: ELIGIBLE.destination ?? FALLBACK,
      result: "recorded",
    },
  }),
  correctSource: async () => ({
    ok: true,
    data: {
      paymentId: ELIGIBLE.paymentId,
      destination: ELIGIBLE.destination ?? FALLBACK,
      result: "superseded",
    },
  }),
  approve: async () => ({
    ok: false,
    error: OWN_REQUEST.approveRefusal ?? "A different member of staff must approve this refund.",
    status: 403,
    errorCode: "approver_is_requester",
  }),
  record: async () => ({ ok: true, data: RECORDED }),
};

const BASE: BankRefundsListProps = {
  search: {},
  status: "requested",
  refunds: [WAITING, OWN_REQUEST, OWN_SOURCE],
  canAct: true,
  loadError: null,
  actions: ACTIONS,
};

/** A captured bank-transfer payment, as the Payments list shows it. */
const PAYMENT_ROW: PaymentsStaffRow = {
  id: ELIGIBLE.paymentId,
  lotId: "lot_1",
  lotTitle: "Golden Hour, oil on canvas",
  lotContext: "Lot 12 · Autumn sale",
  buyerId: "user_1",
  buyer: "Ada Lovelace",
  sellerId: "seller_1",
  amount: "£4,500.00",
  amountPence: 450_000,
  platformFee: "£450.00",
  status: "captured",
  statusPresentation: { label: "Captured", tone: "success" },
  fulfilment: null,
  createdAt: "2026-12-10T10:00:00.000Z",
  xero: { invoiceNumber: null, invoiceUrl: null, syncStatus: null, lastError: null },
  canCapture: false,
  canRefund: true,
  paidByCard: false,
};

const PAYMENT_PAGE: PaymentsStaffListProps = {
  search: { payment: PAYMENT_ROW.id },
  view: "all",
  rows: [PAYMENT_ROW],
  summary: { totalVolume: 4500, captured: 4500, pending: 0, refunded: 0 },
  attentionCounts: { manualReviewCount: 0, disputesOpen: 0 },
  canWritePayments: true,
  canBankRefund: true,
  bankRefund: ACTIONS,
  canOpenLot: true,
  canOpenClient: true,
  exportFilters: {},
  pageSize: 25,
  pagination: null,
  loadError: null,
};

/** The signed-in person the fixture pages stand for: a finance staff member. */
const FIXTURE_VIEWER = {
  role: "staff",
  staffRoles: normalizeStaffRoles(["finance"]),
  name: "Finance fixture",
} as const;

const PAYMENT_PAYMENT = { id: PAYMENT_ROW.id, title: "Golden Hour · Ada Lovelace · £4,500.00" };

export type BankRefundScenario = {
  id: string;
  title: string;
  render: () => ReactNode;
};

const list = (props: BankRefundsListProps) => () => <BankRefundsList {...props} />;

export const BANK_REFUND_SCENARIOS: readonly BankRefundScenario[] = [
  {
    id: "payment-request",
    title: "Payments: Request bank refund, started from the payment",
    render: () => (
      <PaymentsStaffList
        {...PAYMENT_PAGE}
        bankRefundStart={{ kind: "request", payment: PAYMENT_PAYMENT }}
      />
    ),
  },
  {
    id: "payment-source",
    title: "Payments: Record sending account",
    render: () => (
      <PaymentsStaffList
        {...PAYMENT_PAGE}
        bankRefundStart={{ kind: "source", payment: PAYMENT_PAYMENT }}
      />
    ),
  },
  {
    id: "approve-screen",
    title: "Approve screen, for a different member of staff",
    render: list({ ...BASE, startWithApprove: { refund: WAITING, failure: null } }),
  },
  {
    id: "withdraw-dialog",
    title: "Withdraw a mistaken request",
    render: list({ ...BASE, startWithWithdraw: WAITING }),
  },
  {
    id: "self-approval-refused",
    title: "Refused: the person who asked cannot approve",
    render: list({
      ...BASE,
      startWithApprove: {
        refund: { ...OWN_REQUEST, canApprove: true, approveRefusal: null },
        failure: OWN_REQUEST.approveRefusal,
      },
    }),
  },
  {
    id: "source-recorder-refused",
    title: "Refused: the person who recorded the account cannot approve",
    render: list({
      ...BASE,
      startWithApprove: {
        refund: { ...OWN_SOURCE, canApprove: true, approveRefusal: null },
        failure: OWN_SOURCE.approveRefusal,
      },
    }),
  },
  {
    id: "empty-state",
    title: "Empty state",
    render: list({ ...BASE, refunds: [] }),
  },
  {
    id: "requested-list",
    title: "List: waiting for approval, own request, own account",
    render: list(BASE),
  },
  {
    id: "list",
    title: "List: approved",
    render: list({ ...BASE, status: "approved", refunds: [APPROVED] }),
  },
  {
    id: "withdrawn",
    title: "Withdrawn",
    render: list({ ...BASE, status: "withdrawn", refunds: [WITHDRAWN] }),
  },
  {
    id: "recorded",
    title: "Recorded in Books",
    render: list({ ...BASE, status: "recorded", refunds: [RECORDED] }),
  },
];

/** The Bank refunds and payment screens on fixture data, one block per state. */
export function BankRefundScenarios({ only }: { only?: string }) {
  return (
    <StaffProductProvider product="bid">
      <StaffTooltipProvider>
        <ViewerCapabilitiesProvider user={FIXTURE_VIEWER}>
          <ExportJobsProvider>
            <div
              data-staff-ui=""
              data-staff-product="bid"
              className="min-h-dvh bg-staff-canvas p-4 text-staff-fg md:p-8"
            >
              <div className="flex flex-col gap-12">
                {BANK_REFUND_SCENARIOS.filter((s) => !only || s.id === only).map((scenario) => (
                  <section key={scenario.id} id={scenario.id} aria-label={scenario.title}>
                    {scenario.render()}
                  </section>
                ))}
              </div>
            </div>
          </ExportJobsProvider>
        </ViewerCapabilitiesProvider>
      </StaffTooltipProvider>
    </StaffProductProvider>
  );
}
