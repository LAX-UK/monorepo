import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import { formatGbpPence } from "../format-money.js";
import type { TemplateVarsByName } from "../types.js";

type Vars = TemplateVarsByName["shop-payout-reduced-seller"];

const printName = (vars: Vars) => `${vars.artworkTitle} · ${vars.editionLabel}`;

export const subject = (vars: Vars) => `Your payout for ${printName(vars)} has changed`;

/**
 * Sent to the seller once, when lax checks a refund and part of it comes off their payout. It says
 * what the buyer was refunded and what the payout is now; it never carries the buyer's name, the
 * refund's reason, or lax's own part of the refund, and it is not sent when lax bears the refund.
 */
export default function ShopPayoutReducedSellerEmail(vars: Vars) {
  const { refundedPence, payoutNowPence, payableOn, payoutUrl } = vars;
  const noPayoutLeft = payoutNowPence === 0;
  return (
    <Layout
      category="finance"
      eyebrow="Payout"
      preview={`Your payout for ${printName(vars)} is now ${formatGbpPence(payoutNowPence)}.`}
      title="Your payout has changed"
    >
      <TextBlock>
        The buyer was refunded {formatGbpPence(refundedPence)} for this print, so{" "}
        {noPayoutLeft
          ? "no payout will be made for it."
          : `your payout is now ${formatGbpPence(payoutNowPence)}.`}
        {!noPayoutLeft && payableOn ? ` You'll be paid on or after ${payableOn}.` : ""} See the
        details in lax account.
      </TextBlock>
      <Button href={payoutUrl}>View payout</Button>
    </Layout>
  );
}
