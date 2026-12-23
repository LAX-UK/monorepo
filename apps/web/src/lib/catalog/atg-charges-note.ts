import type { AtgLotResult } from "@/lib/catalog/atg-lot-result";
import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";
import { type AtgBuyerCharges, atgBuyerCharges } from "@auction/types";
import type { Sale } from "@auction/types";

/** The terms clause that lists every charge on top of the hammer. */
export const ATG_CHARGES_TERMS_HREF = "/terms#charges";
export const ATG_CHARGES_TERMS_LABEL = "See full terms";

export type AtgChargesNote = {
  /** What a winning bidder pays on top of the hammer, in one sentence with the total. */
  text: string;
  termsHref: string;
  termsLabel: string;
};

type ChargesSale = Pick<Sale, "atgBuyerPremiumRate">;

/**
 * The charges apply to a bidder who may still win: before and while bidding, and while results are
 * awaited. Once the sale has ended, or a lot has its result, there is nothing left to warn about.
 */
function chargesStillMatter(phase: AtgSalePhase, lot: AtgLotResult | undefined): boolean {
  if (phase === "ended") return false;
  return lot === undefined || lot.kind === "open" || lot.kind === "closed";
}

/** "Charges: 10% buyer's premium + VAT, and a 3% internet surcharge + VAT, on the hammer price." */
function chargesSentence(charges: AtgBuyerCharges): string {
  const surcharge = `a ${charges.surchargePercent}% internet surcharge + VAT`;
  const parts =
    charges.premiumPercent === "0"
      ? surcharge
      : `${charges.premiumPercent}% buyer's premium + VAT, and ${surcharge}`;
  return `Charges: ${parts}, on the hammer price. ${charges.totalPercent}% in total.`;
}

/**
 * The charges line of an ATG-run sale or lot panel, from the flat premium the API sends for the
 * sale and the shared ATG fee rates. Null when it does not apply, or when the API sent no rate
 * (the sale has bands, or ATG may not hold the current rate): the line is never guessed.
 */
export function atgChargesNote(
  sale: Partial<ChargesSale>,
  phase: AtgSalePhase,
  lot?: AtgLotResult,
): AtgChargesNote | null {
  if (!chargesStillMatter(phase, lot)) return null;
  const charges = atgBuyerCharges(sale.atgBuyerPremiumRate);
  if (!charges) return null;
  return {
    text: chargesSentence(charges),
    termsHref: ATG_CHARGES_TERMS_HREF,
    termsLabel: ATG_CHARGES_TERMS_LABEL,
  };
}
