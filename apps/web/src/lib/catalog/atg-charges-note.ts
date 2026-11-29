import type { AtgLotResult } from "@/lib/catalog/atg-lot-result";
import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";
import { atgBuyerCharges } from "@auction/types";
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

type ChargesSale = Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers">;

/**
 * The charges apply to a bidder who may still win: before and while bidding, and while results are
 * awaited. Once the sale has ended, or a lot has its result, there is nothing left to warn about.
 */
function chargesStillMatter(phase: AtgSalePhase, lot: AtgLotResult | undefined): boolean {
  if (phase === "ended") return false;
  return lot === undefined || lot.kind === "open" || lot.kind === "closed";
}

/**
 * The charges line of an ATG-run sale or lot panel, from the sale's own premium and the shared
 * ATG fee rates. Null when it does not apply, or when the sale has bands or no usable flat rate.
 */
export function atgChargesNote(
  sale: Partial<ChargesSale>,
  phase: AtgSalePhase,
  lot?: AtgLotResult,
): AtgChargesNote | null {
  if (!chargesStillMatter(phase, lot)) return null;
  const charges = atgBuyerCharges(sale);
  if (!charges) return null;
  return {
    text: `Charges: ${charges.premiumPercent}% buyer's premium + VAT, and a ${charges.surchargePercent}% internet surcharge + VAT, on the hammer price. ${charges.totalPercent}% in total.`,
    termsHref: ATG_CHARGES_TERMS_HREF,
    termsLabel: ATG_CHARGES_TERMS_LABEL,
  };
}
