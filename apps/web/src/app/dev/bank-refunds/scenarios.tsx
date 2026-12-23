"use client";

import type { BankRefundActions } from "@/components/admin/finance/bank-refund-dialogs";
import {
  BankRefundsList,
  type BankRefundsListProps,
} from "@/components/admin/finance/bank-refunds-list";
import {
  APPROVED,
  ELIGIBLE,
  OWN_REQUEST,
  RECORDED,
  WAITING,
} from "@/lib/admin/finance/bank-refunds.fixtures";
import { StaffProductProvider, StaffTooltipProvider } from "@auction/staff-ui";

/** Stand-ins for the server actions: every call answers on the page, nothing reaches the API. */
const ACTIONS: BankRefundActions = {
  lookUp: async () => ({ ok: true, data: ELIGIBLE }),
  request: async () => ({ ok: true, data: WAITING }),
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
  refunds: [WAITING, OWN_REQUEST],
  canAct: true,
  loadError: null,
  actions: ACTIONS,
};

export type BankRefundScenario = { id: string; title: string; props: BankRefundsListProps };

export const BANK_REFUND_SCENARIOS: readonly BankRefundScenario[] = [
  {
    id: "request-form",
    title: "Request form, destination locked",
    props: { ...BASE, startWithRequest: { paymentId: ELIGIBLE.paymentId, eligible: ELIGIBLE } },
  },
  {
    id: "approve-screen",
    title: "Approve screen, for a different member of staff",
    props: { ...BASE, startWithApprove: { refund: WAITING, failure: null } },
  },
  {
    id: "self-approval-refused",
    title: "Refused: the person who asked cannot approve",
    props: {
      ...BASE,
      startWithApprove: {
        refund: { ...OWN_REQUEST, canApprove: true, approveRefusal: null },
        failure: OWN_REQUEST.approveRefusal,
      },
    },
  },
  {
    id: "empty-state",
    title: "Empty state",
    props: { ...BASE, refunds: [] },
  },
  {
    id: "list",
    title: "List: waiting, own request, approved",
    props: { ...BASE, refunds: [WAITING, OWN_REQUEST, APPROVED] },
  },
  {
    id: "recorded",
    title: "Recorded in Books",
    props: { ...BASE, status: "recorded", refunds: [RECORDED] },
  },
];

/** The Bank refunds page on fixture data, one block per state. */
export function BankRefundScenarios({ only }: { only?: string }) {
  return (
    <StaffProductProvider product="bid">
      <StaffTooltipProvider>
        <div
          data-staff-ui=""
          data-staff-product="bid"
          className="min-h-dvh bg-staff-canvas p-4 text-staff-fg md:p-8"
        >
          <div className="flex flex-col gap-12">
            {BANK_REFUND_SCENARIOS.filter((s) => !only || s.id === only).map((scenario) => (
              <section key={scenario.id} id={scenario.id} aria-label={scenario.title}>
                <BankRefundsList {...scenario.props} />
              </section>
            ))}
          </div>
        </div>
      </StaffTooltipProvider>
    </StaffProductProvider>
  );
}
