import type { EditionRunTx, RunArtwork } from "./edition-run.ports.js";

/**
 * Asks the Zoho fulfilment mirror to re-read an artwork's print group (`shop.editions.allocated`
 * is a "group" trigger, keyed by the artwork id). Raised whenever the run's split or its prints
 * change after the artwork was created, so `Total_Edition_Quantity` and the
 * `Collector_Allocation` / `Artist_Allocation` / `LAX_Allocation` counts in Zoho stay current.
 */
export async function requestPrintGroupMirror(
  tx: EditionRunTx,
  artwork: Pick<RunArtwork, "artworkId" | "importKey">,
  editionCount: number,
): Promise<void> {
  await tx.events.append({
    aggregateType: "shop_artwork",
    aggregateId: artwork.artworkId,
    eventType: "shop.editions.allocated",
    payload: { schemaVersion: 1, importKey: artwork.importKey, editionCount },
  });
}
