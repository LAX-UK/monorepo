import { REINVOICE_COPY, reinvoiceVm } from "@/lib/admin/reoffer/reinvoice.vm";
import {
  KeyValueList,
  Section,
  StaffDate,
  formatStaffDate,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { ReinvoiceStatus, StaffBuyerDefault, StaffReoffer } from "@auction/validators";
import { type RaiseReinvoice, ReinvoiceAction } from "./reinvoice-action";

type Props = {
  buyerDefault: StaffBuyerDefault;
  /** The latest offer, whose shortfall staff read here; none before the first offer. */
  latestOffer: StaffReoffer | null;
  /** The lot, for the Re-invoice row; with no status the row is left out. */
  lot?: { id: string; title: string };
  /** Where Re-invoice stands for the cancelled invoice. */
  reinvoice?: ReinvoiceStatus | null;
  /** Only the fixture page passes this, to show each state without an API. */
  raise?: RaiseReinvoice;
};

/**
 * The facts of the default, kept on the rail: when it was recorded and by whom, the original sale,
 * the cancelled invoice, the reason, and what the default may be worth to LAX. The claimable amount
 * is for staff only and is recorded, never charged.
 */
export function BuyerDefaultCard({ buyerDefault, latestOffer, lot, reinvoice, raise }: Props) {
  // Once the sale is invoiced again there is no shortfall to claim, so the amount is not shown.
  const reinvoiced = reinvoice?.state === "done";
  const shortfall = reinvoiced ? null : (latestOffer?.claimableShortfall ?? null);
  const invoice = buyerDefault.voidedInvoiceNumber;
  const reinvoiceRow = lot ? reinvoiceVm(reinvoice, lot.title) : null;
  return (
    <Section title="Buyer default">
      <KeyValueList
        items={[
          {
            label: "Recorded",
            value: (
              <span className="flex flex-col">
                <StaffDate value={buyerDefault.recordedAt} withTime />
                {buyerDefault.recordedByName ? (
                  <span className="text-staff-xs text-staff-muted">
                    by {buyerDefault.recordedByName}
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            label: "Original sale",
            value: (
              <span className="flex flex-col">
                {formatStaffMoney(buyerDefault.originalHammerMinor)} hammer
                <span className="text-staff-xs text-staff-muted">
                  Won {formatStaffDate(buyerDefault.wonAt)}
                </span>
              </span>
            ),
          },
          ...(invoice
            ? [
                {
                  label: "Cancelled invoice (credit note)",
                  value: (
                    <span className="flex flex-col">
                      {invoice}
                      {buyerDefault.voidedInvoiceTotalMinor !== null ? (
                        <span className="text-staff-xs text-staff-muted">
                          {formatStaffMoney(buyerDefault.voidedInvoiceTotalMinor)}
                          {buyerDefault.voidedInvoiceDueAt
                            ? ` · was due ${formatStaffDate(buyerDefault.voidedInvoiceDueAt)}`
                            : ""}
                        </span>
                      ) : null}
                    </span>
                  ),
                },
              ]
            : []),
          ...(reinvoiceRow && lot && buyerDefault.voidedInvoiceId
            ? [
                {
                  label: REINVOICE_COPY.label,
                  value: (
                    <ReinvoiceAction
                      lotId={lot.id}
                      invoiceId={buyerDefault.voidedInvoiceId}
                      vm={reinvoiceRow}
                      {...(raise ? { raise } : {})}
                    />
                  ),
                },
              ]
            : []),
          { label: "Reason", value: buyerDefault.reason },
          {
            label: "Buyer's bidding",
            value: buyerDefault.buyerRestricted ? "Paused" : "Not paused",
          },
          ...(shortfall
            ? [
                {
                  label: "Claimable",
                  value: (
                    <span className="flex flex-col">
                      {formatStaffMoney(shortfall.totalMinor)}
                      <span className="text-staff-xs text-staff-muted">
                        {formatStaffMoney(shortfall.hammerDifferenceMinor)} shortfall +{" "}
                        {formatStaffMoney(shortfall.premiumLostMinor)} premium · not charged
                      </span>
                    </span>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Section>
  );
}
