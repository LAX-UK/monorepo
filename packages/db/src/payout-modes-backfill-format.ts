import type { PayoutModesReport } from "./payout-modes-backfill.js";

const pounds = (minor: number) => `£${(minor / 100).toFixed(2)}`;

/** The lines a dry run prints: one per payout it would change or cannot classify, then the totals. */
/** The transfer value is printed only when it is a Stripe transfer ID; anything else is free text. */
function transferLabel(value: string | null): string {
  if (value === null) return "none";
  return /^tr_[A-Za-z0-9]+$/.test(value) ? value : `free text (${value.length} chars)`;
}

/** One line per payout a run would change or cannot classify: the same lines a dry run and --apply print. */
export function formatPayoutLines(payouts: PayoutModesReport["payouts"]): string[] {
  const out: string[] = [];
  for (const p of payouts) {
    const does: string[] = [];
    if (p.addsDisbursement) {
      does.push(
        p.bucket === "stripe_transfer"
          ? "add legacy Stripe money movement"
          : "add legacy outside-Stripe money movement (method Other; finance to confirm)",
      );
    }
    if (p.setsPaidMethod) does.push(`set paid_method ${p.setsPaidMethod}`);
    if (p.markedPaidByHand) {
      does.push("marked paid by hand with a typed transfer ID: finance to confirm it was Stripe");
    }
    out.push(
      `payout ${p.payoutId} (${p.status}, net ${pounds(p.netMinor)}${p.reversedMinor > 0 ? `, reversed ${pounds(p.reversedMinor)}` : ""}, transfer ${transferLabel(p.stripeTransferId)}): ${
        p.bucket === "unclassified" ? "UNCLASSIFIED, left as it is" : does.join("; ")
      }`,
    );
  }
  return out;
}

export function formatPayoutModesReport(report: PayoutModesReport): string[] {
  const out = formatPayoutLines(report.payouts);
  const c = report.counts;
  out.push(
    `${c.legacyStripeDisbursements} legacy Stripe and ${c.legacyOutsideStripeDisbursements} legacy outside-Stripe money movements would be added; paid_method would be set on ${c.paidMethodStripe} stripe, ${c.paidMethodOutsideStripe} outside_stripe and ${c.paidMethodNone} none; ${c.unclassified} payout(s) no rule covers.`,
  );
  for (const seller of report.combine.sellers) {
    out.push(
      `seller ${seller.legalEntityId}: open payouts would combine onto ${seller.keepPayoutId} (net ${pounds(seller.keptNetMinor)} -> ${pounds(seller.newNetMinor)})`,
    );
    for (const closing of seller.closing) {
      out.push(
        `  close payout ${closing.payoutId} as void (net ${pounds(closing.netMinor)}), moving ${closing.lines.length} line(s)`,
      );
      for (const line of closing.lines) {
        out.push(`    move line ${line.lineId} (${line.kind}, ${pounds(line.amountMinor)})`);
      }
    }
  }
  for (const bill of report.combine.booksBills) {
    const moved = bill.figuresMoved
      ? `; its figures moved since: the bill was ${pounds(bill.billMinor)}, the payout now nets ${pounds(bill.payoutNetMinor)}`
      : "";
    const then = bill.closedInto
      ? `payout ${bill.payoutId} is closed into ${bill.closedInto} and is never billed`
      : `payout ${bill.payoutId} is billed again as ${bill.rebilledAs} at its first exit from open, dated that day`;
    out.push(
      `Books bill ${bill.documentId} (${bill.state}${bill.target ? `, ${bill.target}` : ""}) would be cancelled: ${then}${moved}`,
    );
  }
  for (const bill of report.leftWithSentBill) {
    out.push(
      `LEFT AS IT IS, Books bill ${bill.documentId} (${bill.state}${bill.target ? `, ${bill.target}` : ""}) of payout ${bill.payoutId} was already sent and cannot be cancelled here: a person cancels it in Books first; its seller's open payouts are not combined`,
    );
  }
  for (const seller of report.leftOpenSellers) {
    out.push(
      `LEFT AS IT IS, seller ${seller} keeps more than one open payout (one was attempted, or its bill was sent)`,
    );
  }
  out.push(
    report.openIndex.state === "exists"
      ? "one-open-payout index: exists"
      : report.openIndex.state === "would_create"
        ? "one-open-payout index: would be created"
        : `one-open-payout index: NOT created, ${report.openIndex.sellers} seller(s) still keep several open payouts`,
  );
  for (const item of report.clawbackPending) {
    out.push(`clawback_pending payout ${item.payoutId} (${pounds(item.netMinor)}) stays as it is`);
  }
  out.push(
    `${report.statements.payoutsWithStoredAddress} payout(s) with a stored statement address: their files move under private storage with the statement change, not here.`,
  );
  return out;
}
