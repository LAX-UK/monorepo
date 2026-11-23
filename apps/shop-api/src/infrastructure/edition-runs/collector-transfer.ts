import type { Database } from "@auction/db";
import { shopArtwork, shopEdition } from "@auction/db/schema";
import { planCollectorTransfer } from "@auction/shop-domain";
import { and, asc, eq, inArray } from "drizzle-orm";
import { insertShopAdminAudit } from "../shop-admin-audit.js";
import {
  type ShopDomainEventPublisherMode,
  createShopDomainEventPublisher,
} from "../shop-domain-event-publisher.js";

export type CollectorTransferResult = {
  /** Open runs whose held prints changed, with what moved. */
  runs: { artworkId: string; transferred: number; keptByLax: number }[];
};

/**
 * Ends the hold on an open run's prints held for the collector, when the original sells (owner
 * decision 2026-11-22): each held print not yet sold transfers to the collector (the buyer of the
 * original: allocation `original_buyer_entitlement`, owned by them, taken off LAX's sale for them
 * to offer through sale authority); each held print LAX already sold, or has committed to a
 * buyer's order, stays LAX's. Runs inside the original sale's transaction, with the prints
 * locked, so it is atomic with the sale and a checkout cannot take a print half way. Idempotent:
 * only prints still marked as held are read, and both outcomes clear the mark, so running it
 * again does nothing. Each run that changed gets an audit row and re-runs the Zoho print group
 * mirror (Held_For_Collector and the holders' counts).
 */
export async function transferHeldPrintsToCollector(
  tx: Database,
  input: {
    originalSaleId: string;
    originalArtworkId: string;
    buyerPartyId: string;
    runArtworkIds: readonly string[];
    domainEventMode: ShopDomainEventPublisherMode;
    now?: Date;
  },
): Promise<CollectorTransferResult> {
  if (input.runArtworkIds.length === 0) return { runs: [] };
  const held = await tx
    .select({
      id: shopEdition.id,
      artworkId: shopEdition.artworkId,
      stockRef: shopEdition.stockRef,
      allocation: shopEdition.allocation,
      heldForBuyer: shopEdition.heldForBuyer,
      listingStatus: shopEdition.listingStatus,
    })
    .from(shopEdition)
    .where(
      and(
        inArray(shopEdition.artworkId, [...input.runArtworkIds]),
        eq(shopEdition.heldForBuyer, true),
      ),
    )
    .orderBy(asc(shopEdition.artworkId), asc(shopEdition.stockRef))
    .for("update");
  if (held.length === 0) return { runs: [] };

  const plan = planCollectorTransfer(held);
  const now = input.now ?? new Date();
  if (plan.transfer.length > 0) {
    await tx
      .update(shopEdition)
      .set({
        allocation: "original_buyer_entitlement",
        ownerPartyId: input.buyerPartyId,
        heldForBuyer: false,
        collectorHoldEndedAt: now,
        // The collector offers their prints themselves, as on a limited run.
        listingStatus: "not_authorised",
        saleAuthorisedAt: null,
      })
      .where(inArray(shopEdition.id, plan.transfer));
  }
  if (plan.keptByLax.length > 0) {
    await tx
      .update(shopEdition)
      .set({ heldForBuyer: false, collectorHoldEndedAt: now })
      .where(inArray(shopEdition.id, plan.keptByLax));
  }

  const transfer = new Set(plan.transfer);
  const byRun = new Map<string, { transferred: number[]; keptByLax: number[] }>();
  for (const print of held) {
    const entry = byRun.get(print.artworkId) ?? { transferred: [], keptByLax: [] };
    (transfer.has(print.id) ? entry.transferred : entry.keptByLax).push(print.stockRef);
    byRun.set(print.artworkId, entry);
  }
  const runRows = await tx
    .select({ id: shopArtwork.id, importKey: shopArtwork.importKey })
    .from(shopArtwork)
    .where(inArray(shopArtwork.id, [...byRun.keys()]));
  const events = createShopDomainEventPublisher(input.domainEventMode);
  const result: CollectorTransferResult = { runs: [] };
  for (const run of runRows) {
    const moved = byRun.get(run.id);
    if (!moved) continue;
    await insertShopAdminAudit(tx, {
      actorSubjectId: "system",
      capability: "original_sale.assign",
      action: "transfer_held_prints_to_collector",
      targetType: "shop_artwork",
      targetId: run.id,
      beforeJson: { heldForCollector: moved.transferred.length + moved.keptByLax.length },
      afterJson: {
        originalSaleId: input.originalSaleId,
        originalArtworkId: input.originalArtworkId,
        collectorPartyId: input.buyerPartyId,
        transferredStockRefs: moved.transferred,
        keptByLaxStockRefs: moved.keptByLax,
      },
    });
    await events.insertInTransaction(tx, {
      aggregateType: "shop_artwork",
      aggregateId: run.id,
      eventType: "shop.editions.allocated",
      producer: "shop-api",
      payload: { schemaVersion: 1, importKey: run.importKey, editionCount: 0 },
    });
    result.runs.push({
      artworkId: run.id,
      transferred: moved.transferred.length,
      keptByLax: moved.keptByLax.length,
    });
  }
  return result;
}
