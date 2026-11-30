import type { PrintAllocationCode, RunRole } from "@auction/artwork-register-contracts";

/** The LAX Shop listing of a run (one per run: main or companion), as the dry run compares it. */
export type PrintRunListing = {
  artworkId: string;
  title: string;
  runKind: "limited" | "open" | null;
  runSize: number | null;
  allocBuyer: number | null;
  allocArtist: number | null;
  allocLax: number | null;
  printSize: string | null;
  printPaper: string | null;
  printPricePence: number | null;
  printPriceFloorPence: number | null;
};

/** Prints of the run sold on paid orders that were not released. */
export type PrintRunSales = {
  firstSaleAt: Date | null;
  highestNumber: number;
  allocated: Record<PrintAllocationCode, number>;
};

export const NO_SALES: PrintRunSales = {
  firstSaleAt: null,
  highestNumber: 0,
  allocated: { COL: 0, ART: 0, LAX: 0 },
};

export type PrintRunListingQuery = {
  /** The original's Zoho Product id (`Linked_Original_Artwork`). */
  originalZohoId: string;
  role: RunRole;
  printSize: string | null;
  printPaper: string | null;
};

/** What LAX Shop holds for a run. Reads only; the dry run never writes. */
export interface PrintRunLaxFactsReader {
  /** The run's listing in LAX Shop, or null when there is none yet. */
  listingFor(query: PrintRunListingQuery): Promise<PrintRunListing | null>;
  sales(listingArtworkId: string): Promise<PrintRunSales>;
}
