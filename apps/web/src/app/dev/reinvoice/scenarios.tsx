"use client";

import { BuyerDefaultCard } from "@/components/admin/reoffer/buyer-default-card";
import type { RaiseReinvoice } from "@/components/admin/reoffer/reinvoice-action";
import { BUYER_DEFAULT, offer } from "@/lib/admin/reoffer/reoffer-fixtures";
import { StaffProductProvider, StaffTooltipProvider } from "@auction/staff-ui";
import type { ReinvoiceStatus } from "@auction/validators";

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

/** What the stand-in for the server action does when staff confirm. */
type Outcome = "raised" | "never" | "refused";

export type ReinvoiceScenario = {
  id: string;
  title: string;
  status: ReinvoiceStatus;
  outcome: Outcome;
};

export const REINVOICE_SCENARIOS: readonly ReinvoiceScenario[] = [
  { id: "available", title: "Available", status: available, outcome: "raised" },
  {
    id: "not-available",
    title: "Not available, with its reason",
    status: {
      state: "not_available",
      canAct: true,
      invoiceId: INVOICE,
      code: "not_credited",
      reason: "The credit note for this invoice has not been issued yet.",
    },
    outcome: "raised",
  },
  {
    id: "money-on-hold",
    title: "Not available, the buyer's money is on hold",
    status: {
      state: "not_available",
      canAct: true,
      invoiceId: INVOICE,
      code: "late_money_held",
      reason: "This money is on hold. Clear the hold before re-invoicing.",
    },
    outcome: "raised",
  },
  {
    id: "money-refunded",
    title: "Not available, some of the money was refunded",
    status: {
      state: "not_available",
      canAct: true,
      invoiceId: INVOICE,
      code: "late_money_refunded",
      reason:
        "Some of this money was refunded. Refund the rest from the payments page, then re-invoice.",
    },
    outcome: "raised",
  },
  {
    id: "no-permission",
    title: "No permission",
    status: { ...available, canAct: false },
    outcome: "raised",
  },
  { id: "confirm", title: "Confirm", status: available, outcome: "raised" },
  {
    id: "confirm-paid",
    title: "Confirm, the buyer has already paid",
    status: { ...available, lateMoneyMinor: 11_440_000 },
    outcome: "raised",
  },
  { id: "saving", title: "Saving", status: available, outcome: "never" },
  { id: "error", title: "Error", status: available, outcome: "refused" },
  {
    id: "done",
    title: "Done",
    status: {
      state: "done",
      canAct: true,
      invoiceId: INVOICE,
      newInvoiceId: "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11",
      newInvoiceNumber: "LAX-B-2026-0500",
    },
    outcome: "raised",
  },
];

const RAISE: Record<Outcome, RaiseReinvoice> = {
  raised: async () => ({
    ok: true,
    data: {
      newInvoiceId: "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11",
      lotId: LOT.id,
      totalMinor: 1,
      paid: false,
    },
  }),
  never: () => new Promise(() => {}),
  refused: async () => ({
    ok: false,
    error: "The new invoice was not raised. Nothing was changed.",
    status: 500,
  }),
};

/** The Buyer default card on fixture data, as it sits in the lot page's rail. */
export function ReinvoiceScenarios({ only }: { only?: string }) {
  return (
    <StaffProductProvider product="bid">
      <StaffTooltipProvider>
        <div
          data-staff-ui=""
          data-staff-product="bid"
          className="min-h-dvh bg-staff-canvas p-4 text-staff-fg md:p-8"
        >
          <div className="flex max-w-sm flex-col gap-8">
            {REINVOICE_SCENARIOS.filter((s) => !only || s.id === only).map((scenario) => (
              <section key={scenario.id} id={scenario.id} aria-label={scenario.title}>
                <BuyerDefaultCard
                  buyerDefault={BUYER_DEFAULT}
                  latestOffer={offer()}
                  lot={LOT}
                  reinvoice={scenario.status}
                  raise={RAISE[scenario.outcome]}
                />
              </section>
            ))}
          </div>
        </div>
      </StaffTooltipProvider>
    </StaffProductProvider>
  );
}
