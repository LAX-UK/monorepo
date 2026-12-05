import { KeyValueList } from "@auction/staff-ui";

/** What a person needs to see before releasing or refunding a held payment. */
export type HeldPaymentFactsInput = {
  lotTitle: string;
  winner: string;
  amount: string;
  /** What a refund returns, shown when it differs from the amount. */
  refundAmount: string;
  refundable: boolean;
  reason: string;
};

/**
 * The held payment's facts in the confirm dialogs, on the payments page and in the work inbox:
 * the lot, the winner, the amount, why it is held and, for a refund, what is left to refund.
 */
export function HeldPaymentFacts({
  row,
  withRefund = false,
}: {
  row: HeldPaymentFactsInput;
  /** Adds what is left to refund; for the refund dialog only. */
  withRefund?: boolean;
}) {
  return (
    <div className="rounded-staff-lg border border-staff-line px-3 py-1">
      <KeyValueList
        items={[
          { label: "Lot", value: row.lotTitle },
          { label: "Winner", value: row.winner },
          { label: "Amount", value: row.amount, numeric: true },
          ...(withRefund && row.refundable && row.refundAmount !== row.amount
            ? [{ label: "Left to refund", value: row.refundAmount, numeric: true }]
            : []),
          { label: "Hold", value: row.reason },
        ]}
      />
    </div>
  );
}
