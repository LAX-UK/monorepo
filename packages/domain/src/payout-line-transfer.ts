import {
  type AllocationOtherLine,
  type AllocationRefusal,
  type AllocationSale,
  allocatePayoutNet,
} from "./payout-allocation.js";
import { poundsLabel } from "./payout-amounts.js";

/**
 * What a send creates in Stripe for a payout: one transfer per sale line, funded by that sale's
 * charge, and at most one transfer with no source for approved extra payments.
 *
 * Public API:
 * - `payoutTransferGroup(payoutId)`: the group every transfer of a payout shares.
 * - `lineTransferKey(...)` / `extraTransferKey(...)`: the idempotency key of one attempt.
 * - `lineTransferMetadata(...)`: what each transfer carries so it can be found again.
 * - `planTransfers(input)`: what is still to send, given what was already sent.
 *
 * `planTransfers` works the whole payout out again from the lines still on it, so a line held
 * during a send changes the figures of the lines not yet sent. A transfer that exists is never
 * changed. When the new figures say a sent line was paid more than it is now owed, nothing more
 * is sent (`sent_more_than_owed`); when less, the difference stays unsent and the payout ends
 * part-sent, to be paid by hand for exactly that amount.
 */
export const EXTRA_TRANSFER_KIND = "extra";
export const LINE_TRANSFER_KIND = "line";

export const payoutTransferGroup = (payoutId: string) => `payout:${payoutId}`;

export function lineTransferKey(input: {
  payoutId: string;
  lineId: string;
  amountMinor: number;
  attempt: number;
}): string {
  return `payout:${input.payoutId}:line:${input.lineId}:${input.amountMinor}:${input.attempt}`;
}

export function extraTransferKey(input: {
  payoutId: string;
  amountMinor: number;
  attempt: number;
}): string {
  return `payout:${input.payoutId}:extra:${input.amountMinor}:${input.attempt}`;
}

export type TransferMetadata = Record<string, string>;

export function lineTransferMetadata(input: {
  payoutId: string;
  legalEntityId: string;
  disbursementId: string;
  lineId: string | null;
}): TransferMetadata {
  return {
    payoutId: input.payoutId,
    legalEntityId: input.legalEntityId,
    disbursementId: input.disbursementId,
    transferKind: input.lineId ? LINE_TRANSFER_KIND : EXTRA_TRANSFER_KIND,
    ...(input.lineId ? { lineId: input.lineId } : {}),
  };
}

/** A sale on the payout with the charge that funds it. */
export type PlanSale = Omit<AllocationSale, "chargeRemainingMinor"> & {
  /** The Stripe charge that paid for the sale; `null` when none could be found. */
  chargeId: string | null;
};

export type PlanInput = {
  sales: ReadonlyArray<PlanSale>;
  otherLines: ReadonlyArray<AllocationOtherLine>;
  /** What each charge can still fund, in pence (charge less refunds less transfers already made). */
  chargeRemaining: ReadonlyMap<string, number>;
  /** Lines with a transfer that exists, is being made or may exist, and its amount. */
  liveLineTransfers: ReadonlyMap<string, number>;
  /** What the live extra-payments transfer, if any, is for. */
  liveExtraMinor: number;
};

export type PlannedTransfer = { lineId: string; amountMinor: number; chargeId: string };

export type PlanRefusalCode =
  | AllocationRefusal["code"]
  | "sent_more_than_owed"
  /** The payout's stored figures are not what its lines come to. */
  | "totals_differ";

export type TransferPlan =
  | {
      ok: true;
      /** What the payout owes, in pence. */
      netMinor: number;
      /** Transfers still to create, in the order they are sent. */
      toSend: PlannedTransfer[];
      extraToSendMinor: number;
      /** Owed to lines already sent but not sent yet: stays for a hand payment. */
      shortfallMinor: number;
    }
  | { ok: false; refusal: { code: PlanRefusalCode; message: string; lineId?: string } };

const UNLIMITED = Number.MAX_SAFE_INTEGER;

export function planTransfers(input: PlanInput): TransferPlan {
  const sales: AllocationSale[] = input.sales.map((sale) => {
    const live = input.liveLineTransfers.get(sale.lineId);
    // A sale already sent is not checked against its charge again: what it can fund is spent.
    const chargeRemainingMinor =
      live !== undefined
        ? UNLIMITED
        : sale.chargeId === null
          ? null
          : (input.chargeRemaining.get(sale.chargeId) ?? null);
    return {
      lineId: sale.lineId,
      netMinor: sale.netMinor,
      lotLabel: sale.lotLabel ?? null,
      chargeRemainingMinor,
    };
  });
  const allocation = allocatePayoutNet({ sales, otherLines: input.otherLines });
  if (!allocation.ok) return { ok: false, refusal: allocation.refusal };

  let overpaid = 0;
  let shortfall = 0;
  const toSend: PlannedTransfer[] = [];
  const spentOnCharge = new Map<string, number>();
  const byLine = new Map(input.sales.map((sale) => [sale.lineId, sale]));
  const ordered = [...allocation.transfers].sort((a, b) =>
    a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0,
  );
  for (const transfer of ordered) {
    const sale = byLine.get(transfer.lineId);
    if (!sale) continue;
    const live = input.liveLineTransfers.get(transfer.lineId);
    if (live !== undefined) {
      if (live > transfer.amountMinor) overpaid += live - transfer.amountMinor;
      else shortfall += transfer.amountMinor - live;
      continue;
    }
    if (!transfer.send || sale.chargeId === null) continue;
    // Several sales can share one charge (a group payment): together they fit what it can fund.
    const before = spentOnCharge.get(sale.chargeId) ?? 0;
    const spent = before + transfer.amountMinor;
    const room = input.chargeRemaining.get(sale.chargeId) ?? 0;
    if (spent > room) {
      const lot = sale.lotLabel ? `Lot ${sale.lotLabel.replace(/^lot /i, "")}` : "A sale";
      return {
        ok: false,
        refusal: {
          code: "charge_too_small",
          message: `${lot}'s payment can fund only ${poundsLabel(Math.max(0, room - before))} of its ${poundsLabel(transfer.amountMinor)}. Check the refund on ${sale.lotLabel ?? "that lot"}, or move it to the next payout.`,
          lineId: transfer.lineId,
        },
      };
    }
    spentOnCharge.set(sale.chargeId, spent);
    toSend.push({
      lineId: transfer.lineId,
      amountMinor: transfer.amountMinor,
      chargeId: sale.chargeId,
    });
  }
  if (input.liveExtraMinor > allocation.extraTransferMinor) {
    overpaid += input.liveExtraMinor - allocation.extraTransferMinor;
  } else if (input.liveExtraMinor > 0) {
    shortfall += allocation.extraTransferMinor - input.liveExtraMinor;
  }
  if (overpaid > 0) {
    return {
      ok: false,
      refusal: {
        code: "sent_more_than_owed",
        message: `Stripe was already sent ${poundsLabel(overpaid)} more than this payout now owes. Nothing more was sent; check the payout.`,
      },
    };
  }
  return {
    ok: true,
    netMinor: allocation.netMinor,
    toSend,
    extraToSendMinor: input.liveExtraMinor > 0 ? 0 : allocation.extraTransferMinor,
    shortfallMinor: shortfall,
  };
}
