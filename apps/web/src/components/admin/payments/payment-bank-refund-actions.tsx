"use client";

import {
  type BankRefundActions,
  type BankRefundPayment,
  REAL_BANK_REFUND_ACTIONS,
} from "@/components/admin/finance/bank-refund-actions";
import { BankRefundRequestDialog } from "@/components/admin/finance/bank-refund-request-dialog";
import { BankSourceDialog } from "@/components/admin/finance/bank-source-dialog";
import { BANK_REFUND_COPY, BANK_SOURCE_COPY } from "@/lib/admin/finance/bank-refunds.vm";
import type { PaymentsStaffRow } from "@/lib/admin/finance/payments-staff-list.vm";
import type { OverflowAction } from "@auction/staff-ui";
import { useCallback, useMemo, useState } from "react";

type Open = { kind: "request" | "source"; payment: BankRefundPayment } | null;

/** The payment as the dialogs name it: the lot, the buyer and the amount. */
function paymentOf(row: PaymentsStaffRow): BankRefundPayment {
  return { id: row.id, title: `${row.lotTitle} · ${row.buyer} · ${row.amount}` };
}

/**
 * The two bank-refund actions of a payment, from a row's `…` menu or the record panel: record the
 * account the money came from, and ask for a refund to it. A request starts here, from the payment
 * (no payment ID is pasted anywhere); the dialogs read what the payment can give back and who
 * recorded its account. Approving, recording and withdrawing are on Finance › Bank refunds.
 */
export function usePaymentBankRefundActions({
  canBankRefund,
  actions = REAL_BANK_REFUND_ACTIONS,
  initial = null,
}: {
  canBankRefund: boolean;
  /** The fixture page passes stand-ins so nothing reaches the API. */
  actions?: BankRefundActions;
  /** The fixture page opens a dialog on load. */
  initial?: Open;
}) {
  const [open, setOpen] = useState<Open>(initial);

  const actionsFor = useCallback(
    (row: PaymentsStaffRow): OverflowAction[] => {
      // A card payment goes back to the card, so a bank refund is never offered on it.
      if (!canBankRefund || row.paidByCard) return [];
      const blocked = row.status === "refunded" ? "This payment was refunded already" : null;
      return [
        {
          id: "bank-source",
          label: BANK_SOURCE_COPY.recordLabel,
          onSelect: () => setOpen({ kind: "source", payment: paymentOf(row) }),
          ...(blocked ? { disabledReason: blocked } : {}),
        },
        {
          id: "bank-refund",
          label: BANK_REFUND_COPY.requestLabel,
          onSelect: () => setOpen({ kind: "request", payment: paymentOf(row) }),
          ...(blocked ? { disabledReason: blocked } : {}),
        },
      ];
    },
    [canBankRefund],
  );

  const close = useCallback(() => setOpen(null), []);
  const dialogs = useMemo(
    () => (
      <>
        <BankRefundRequestDialog
          payment={open?.kind === "request" ? open.payment : null}
          onOpenChange={(next) => {
            if (!next) close();
          }}
          actions={actions}
        />
        <BankSourceDialog
          payment={open?.kind === "source" ? open.payment : null}
          onOpenChange={(next) => {
            if (!next) close();
          }}
          actions={actions}
        />
      </>
    ),
    [open, actions, close],
  );

  return { actionsFor, dialogs };
}
