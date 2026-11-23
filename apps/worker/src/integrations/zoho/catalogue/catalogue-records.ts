import type { PrintRunRecord } from "@auction/artwork-register-contracts";
import type { CatalogueProduct } from "../artwork/catalogue-product.js";

/**
 * The Zoho records the catalogue-master inbound sync reads, as plain values. Nothing here depends
 * on how Zoho spells its fields: the reader maps them.
 */

/** A `Print_Products` record: one print run of an original (design 1.3). */
export type CataloguePrintRun = PrintRunRecord & {
  id: string;
  /** Zoho's Modified_Time, or null when Zoho sent none we can read. */
  modifiedAt: Date | null;
  /** The record name (the run's title). */
  name: string | null;
  /** `Print_Group_ID` as Zoho holds it (written by LAX on a main run). */
  printGroupId: string | null;
  /** `LAX_Run_Ref` as Zoho holds it (written once by LAX, never re-derived). */
  runRef: string | null;
};

/** Another `Print_Products` record of the same original, as the sibling checks read it. */
export type CatalogueSiblingRun = {
  id: string;
  runRole: string | null;
  printSize: string | null;
  printPaper: string | null;
};

/** A `Products` record read for the catalogue conventions: the artwork fields and its collection. */
export type CatalogueOriginal = CatalogueProduct & {
  /** `Collection_Code` (the collection segment LAX issues the stock code under). */
  collectionCode: string | null;
};
