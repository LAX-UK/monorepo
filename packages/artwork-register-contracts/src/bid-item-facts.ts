import type { BidItemType } from "./item-type.js";

/**
 * A Bid item's facts as the register keeps them (zoho-catalogue-master 1.2, 5; PR 5). Types only,
 * so the register entry can name them without depending on the Bid item rules (`bid-item.ts`).
 */

export type BidCategoryValue = string | number | null;

/**
 * What LAX keeps of a Bid item's Zoho fields (`artwork_register.category_details`). One value per
 * field, as Zoho holds it; the category fields only for the item's own category.
 */
export type BidItemDetails = {
  materials: string | null;
  conditionSummary: string | null;
  provenance: string | null;
  /** The category fields of section 5, by Zoho API name. */
  fields: Record<string, BidCategoryValue>;
};

/** A Bid item's facts on its register entry. */
export type BidItemFacts = {
  itemType: BidItemType;
  /** `Maker` in Zoho (brand, house or designer); null when Zoho has none. */
  maker: string | null;
  details: BidItemDetails;
  /**
   * Who intake staff noted as bringing the item in (`Proposed_Consignor`). Only a suggestion,
   * shown when the consignor agreement is attached; LAX never writes it and never acts on it.
   * Kept apart from the details: it names a person, and catalogue changes carry no personal data.
   */
  proposedConsignor: ProposedConsignor | null;
  /** `Restricted_Material` as Zoho holds it, or null when blank. */
  restrictedMaterial: string | null;
  /**
   * The `Restricted_Material` value an Administrator cleared in LAX, or null. A clearance is for
   * the value it cleared: when Zoho's value changes, it lapses and the item is held again.
   */
  restrictedMaterialCleared: string | null;
};

/** A Zoho `Contacts` record named in `Proposed_Consignor`. */
export type ProposedConsignor = { zohoContactId: string; name: string | null };

export const EMPTY_BID_ITEM_DETAILS: BidItemDetails = {
  materials: null,
  conditionSummary: null,
  provenance: null,
  fields: {},
};
