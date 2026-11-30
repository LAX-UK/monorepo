import { runRoleFromZoho } from "@auction/artwork-register-contracts";
import type { IArtworkRegisterReader } from "@auction/persistence/interfaces";
import type { PrintRunContext } from "./assess-print-run.js";
import type { LiveRunContext } from "./catalogue-live-apply.js";
import type { CataloguePrintRun, CatalogueSiblingRun } from "./catalogue-records.js";
import { NO_SALES, type PrintRunLaxFactsReader } from "./print-run-lax-facts.js";

export type PrintRunLaxContextDeps = {
  register: Pick<IArtworkRegisterReader, "findById" | "findByZohoProductId">;
  shop: Pick<PrintRunLaxFactsReader, "listingFor" | "sales">;
};

/**
 * What LAX holds for a run, read the one way every path assesses it (the inbound sync's passes,
 * notices and re-checks, and the revert's copy-back): the linked original and the run's own
 * register rows, its LAX Shop listing and that listing's sales. The pure `assessPrintRun` decides
 * from it, so a value the live sync would hold is held on every path.
 */
export async function readPrintRunLaxContext(
  run: CataloguePrintRun,
  deps: PrintRunLaxContextDeps,
  extra: { siblings: readonly CatalogueSiblingRun[]; allowlisted: boolean },
): Promise<{ assess: PrintRunContext; live: LiveRunContext }> {
  const { register, shop } = deps;
  const original = run.linkedOriginalArtwork
    ? await register.findByZohoProductId(run.linkedOriginalArtwork)
    : null;
  const printRow = await register.findByZohoProductId(run.id);
  const sourceOriginal = printRow?.sourceOriginalId
    ? await register.findById(printRow.sourceOriginalId)
    : null;
  const role = runRoleFromZoho(run.runRole);
  const listing =
    run.linkedOriginalArtwork && role
      ? await shop.listingFor({
          originalZohoId: run.linkedOriginalArtwork,
          role,
          printSize: run.printSize,
          printPaper: run.printPaper,
        })
      : null;
  const sales = listing ? await shop.sales(listing.artworkId) : NO_SALES;
  const live: LiveRunContext = {
    original: original?.kind === "original" ? original : null,
    printRow: printRow?.kind === "print" ? printRow : null,
    listing,
  };
  return {
    live,
    assess: {
      original: live.original,
      printRow: live.printRow,
      appliedOriginalZohoId: sourceOriginal?.zohoProductId ?? null,
      listing,
      sales,
      siblings: extra.siblings,
      allowlisted: extra.allowlisted,
    },
  };
}
