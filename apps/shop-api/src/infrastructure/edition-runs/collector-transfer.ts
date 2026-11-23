import type { Database } from "@auction/db";
import { shopArtwork, shopEdition, shopOriginalSale } from "@auction/db/schema";
import { planCollectorTransfer } from "@auction/shop-domain";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { insertShopAdminAudit } from "../shop-admin-audit.js";
import {
  type ShopDomainEventPublisherMode,
  createShopDomainEventPublisher,
} from "../shop-domain-event-publisher.js";

type DomainEvents = ReturnType<typeof createShopDomainEventPublisher>;

export type CollectorTransferResult = {
  /** Open runs whose held prints changed, with what moved. */
  runs: { artworkId: string; transferred: number; keptByLax: number; awaitingOrder: number }[];
};

type HeldPrint = {
  id: string;
  artworkId: string;
  stockRef: number;
  allocation: typeof shopEdition.$inferSelect.allocation;
  heldForBuyer: boolean;
  listingStatus: string;
};

const heldPrintColumns = {
  id: shopEdition.id,
  artworkId: shopEdition.artworkId,
  stockRef: shopEdition.stockRef,
  allocation: shopEdition.allocation,
  heldForBuyer: shopEdition.heldForBuyer,
  listingStatus: shopEdition.listingStatus,
};

/**
 * Ends the hold on an open run's prints held for the collector, when the original sells (owner
 * decision 2026-11-22): each held print not yet sold transfers to the collector (the buyer of the
 * original: allocation `original_buyer_entitlement`, owned by them, taken off LAX's sale for them
 * to offer through sale authority); each held print LAX sold stays LAX's. A held print in an
 * unpaid checkout or order hold is not sold, so it stays held: `settleCollectorHoldsForPrints`
 * transfers it when that order is released, or keeps it LAX's when it is paid.
 *
 * Runs inside the original sale's transaction. The caller has locked the original and its runs
 * (`shop_artwork` rows, in id order), the same row lock a batch of new prints takes first, so a
 * batch added at the same moment either commits before this reads the held prints, or waits and
 * then sees the sale assigned and gives the collector their prints directly. The held prints are
 * locked too, so a checkout cannot take one half way. Idempotent: only prints still marked as held
 * are read; transferring or keeping clears the mark, and a print still awaiting its order is left
 * as it was, so running it again changes and audits nothing.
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
    .select(heldPrintColumns)
    .from(shopEdition)
    .where(
      and(
        inArray(shopEdition.artworkId, [...input.runArtworkIds]),
        eq(shopEdition.heldForBuyer, true),
      ),
    )
    .orderBy(asc(shopEdition.artworkId), asc(shopEdition.stockRef))
    .for("update");
  return applyCollectorPlan(tx, held, {
    collectorFor: () => ({
      partyId: input.buyerPartyId,
      originalSaleId: input.originalSaleId,
      originalArtworkId: input.originalArtworkId,
    }),
    actorSubjectId: "system",
    capability: "original_sale.assign",
    events: createShopDomainEventPublisher(input.domainEventMode),
    now: input.now ?? new Date(),
  });
}

/**
 * Settles the collector hold of prints whose order just changed: call it after a reservation or
 * order hold is released (checkout expired, cancelled or failed; hold released or expired) or a
 * reservation is paid. A print not held, or held while its original is still unsold, is left
 * alone (the hold carries on). Once the original has sold, a released print transfers to the
 * collector and a paid one stays LAX's, each with an audit row. Same transaction as the change,
 * after it; the prints are locked. Cheap when nothing is held: one indexed read.
 */
export async function settleCollectorHoldsForPrints(
  tx: Database,
  input: {
    editionIds: readonly string[];
    actorSubjectId: string;
    capability: string;
    events: DomainEvents;
    now?: Date;
  },
): Promise<CollectorTransferResult> {
  if (input.editionIds.length === 0) return { runs: [] };
  const held = await tx
    .select(heldPrintColumns)
    .from(shopEdition)
    .where(and(inArray(shopEdition.id, [...input.editionIds]), eq(shopEdition.heldForBuyer, true)))
    .orderBy(asc(shopEdition.artworkId), asc(shopEdition.stockRef))
    .for("update");
  if (held.length === 0) return { runs: [] };
  const collectors = new Map<string, Collector | null>();
  for (const artworkId of new Set(held.map((print) => print.artworkId))) {
    collectors.set(artworkId, await findRunCollectorSale(tx, artworkId));
  }
  return applyCollectorPlan(tx, held, {
    collectorFor: (artworkId) => collectors.get(artworkId) ?? null,
    actorSubjectId: input.actorSubjectId,
    capability: input.capability,
    events: input.events,
    now: input.now ?? new Date(),
  });
}

type Collector = { partyId: string; originalSaleId: string; originalArtworkId: string };

/** The assigned sale of a run's original: who the collector is, once the original has sold. */
async function findRunCollectorSale(tx: Database, runArtworkId: string): Promise<Collector | null> {
  const [row] = await tx
    .select({
      partyId: shopOriginalSale.buyerPartyId,
      originalSaleId: shopOriginalSale.id,
      originalArtworkId: shopOriginalSale.artworkId,
    })
    .from(shopArtwork)
    .innerJoin(
      shopOriginalSale,
      and(
        eq(shopOriginalSale.artworkId, shopArtwork.sourceOriginalArtworkId),
        eq(shopOriginalSale.status, "assigned"),
      ),
    )
    .where(eq(shopArtwork.id, runArtworkId))
    .orderBy(desc(shopOriginalSale.updatedAt))
    .limit(1);
  return row ?? null;
}

async function applyCollectorPlan(
  tx: Database,
  held: readonly HeldPrint[],
  ctx: {
    collectorFor: (runArtworkId: string) => Collector | null;
    actorSubjectId: string;
    capability: string;
    events: DomainEvents;
    now: Date;
  },
): Promise<CollectorTransferResult> {
  const result: CollectorTransferResult = { runs: [] };
  if (held.length === 0) return result;
  const byRun = new Map<string, HeldPrint[]>();
  for (const print of held) {
    byRun.set(print.artworkId, [...(byRun.get(print.artworkId) ?? []), print]);
  }
  const runRows = await tx
    .select({ id: shopArtwork.id, importKey: shopArtwork.importKey })
    .from(shopArtwork)
    .where(inArray(shopArtwork.id, [...byRun.keys()]))
    .orderBy(asc(shopArtwork.id));
  for (const run of runRows) {
    const prints = byRun.get(run.id) ?? [];
    const collector = ctx.collectorFor(run.id);
    if (!collector) continue;
    const plan = planCollectorTransfer(prints);
    if (plan.transfer.length === 0 && plan.keptByLax.length === 0) continue;
    if (plan.transfer.length > 0) {
      await tx
        .update(shopEdition)
        .set({
          allocation: "original_buyer_entitlement",
          ownerPartyId: collector.partyId,
          heldForBuyer: false,
          collectorHoldEndedAt: ctx.now,
          // The collector offers their prints themselves, as on a limited run.
          listingStatus: "not_authorised",
          saleAuthorisedAt: null,
        })
        .where(inArray(shopEdition.id, plan.transfer));
    }
    if (plan.keptByLax.length > 0) {
      await tx
        .update(shopEdition)
        .set({ heldForBuyer: false, collectorHoldEndedAt: ctx.now })
        .where(inArray(shopEdition.id, plan.keptByLax));
    }
    const refsOf = (ids: readonly string[]) => {
      const wanted = new Set(ids);
      return prints.filter((print) => wanted.has(print.id)).map((print) => print.stockRef);
    };
    await insertShopAdminAudit(tx, {
      actorSubjectId: ctx.actorSubjectId,
      capability: ctx.capability,
      action: "transfer_held_prints_to_collector",
      targetType: "shop_artwork",
      targetId: run.id,
      beforeJson: { heldForCollector: prints.length },
      afterJson: {
        originalSaleId: collector.originalSaleId,
        originalArtworkId: collector.originalArtworkId,
        collectorPartyId: collector.partyId,
        transferredStockRefs: refsOf(plan.transfer),
        keptByLaxStockRefs: refsOf(plan.keptByLax),
        // Still held: in an unpaid checkout or order hold, settled when that order is.
        awaitingOrderStockRefs: refsOf(plan.awaitingOrder),
      },
    });
    await ctx.events.insertInTransaction(tx, {
      aggregateType: "shop_artwork",
      aggregateId: run.id,
      eventType: "shop.editions.allocated",
      producer: "shop-api",
      payload: { schemaVersion: 1, importKey: run.importKey, editionCount: 0 },
    });
    result.runs.push({
      artworkId: run.id,
      transferred: plan.transfer.length,
      keptByLax: plan.keptByLax.length,
      awaitingOrder: plan.awaitingOrder.length,
    });
  }
  return result;
}
