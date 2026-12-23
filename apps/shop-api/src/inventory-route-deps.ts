import type { ReopenArtListingService } from "./application/admin/reopen-art-listing.service.js";
import type {
  PrintCatalogueMaster,
  ZohoPrintCatalogueService,
} from "./application/edition-runs/zoho-print-catalogue.service.js";
import type { ArtListingLookup } from "./application/ports/art-listing-lookup.js";
import type { QcReadyToPack } from "./application/ports/qc-ready-to-pack.js";

/** What the machine-authenticated `/internal/inventory` routes need (LAX Bid and the worker call them). */
export type InventoryRouteDeps = {
  reopen: Pick<ReopenArtListingService, "reopen">;
  /** lax.art listings by Zoho Product id, for the LAX listing the worker writes to Zoho. */
  lookup: ArtListingLookup;
  /** Zoho's quality check passing, for the print's production task. */
  qcReady: QcReadyToPack;
  /** Zoho's print catalogue applied to LAX Shop's prints listings (the flip, PR 3b). */
  printCatalogue: Pick<ZohoPrintCatalogueService, "apply">;
  /**
   * `PRINT_CATALOGUE_MASTER`. While `lax`, Shop Admin owns the print fields, so a live
   * (`zoho_master`, not dry-run) apply is refused; the revert's copy-back is always allowed.
   */
  printCatalogueMaster: PrintCatalogueMaster;
  /** The credential both products hold; unset means the boundary is closed (503), not open. */
  machine: { clientId: string | undefined; clientSecret: string | undefined };
};
