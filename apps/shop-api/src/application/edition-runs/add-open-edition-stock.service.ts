import {
  type EditionRunSpec,
  STOCK_BATCH_LIMIT,
  ShopDomainError,
  allocateOpenBatch,
  isOpenRun,
} from "@auction/shop-domain";
import { notFound } from "../../errors/shop-api-error.js";
import { withAdminIdempotency } from "../admin/with-admin-idempotency.js";
import type { EditionStockBatch } from "../ports/edition-run.repository.js";
import type { StockBatchCommand } from "./edition-run-input.js";
import type { EditionRunTx, EditionRunUnitOfWork, StaffCommand } from "./edition-run.ports.js";
import { requestPrintGroupMirror } from "./print-group-mirror.js";

const CAPABILITY = "catalogue.write";

export type AddStockResult = {
  batchId: string;
  firstStockRef: number;
  quantity: number;
  buyerCount: number;
  heldForBuyerCount: number;
  laxPrintsOnSale: number;
};

/**
 * The stock references LAX owns in a batch: the collector's part it holds (first in the batch),
 * then its own part (last, after the artist's).
 */
export function laxStockRefs(batch: EditionStockBatch): number[] {
  const held = Array.from({ length: batch.heldForBuyerCount }, (_, i) => batch.firstStockRef + i);
  const ownFrom =
    batch.firstStockRef + batch.buyerCount + batch.heldForBuyerCount + batch.artistCount;
  const own = Array.from(
    { length: batch.laxCount - batch.heldForBuyerCount },
    (_, i) => ownFrom + i,
  );
  return [...held, ...own];
}

/**
 * Adds a batch of unnumbered prints to an open edition, split between the buyer of the original
 * (the collector), the artist and LAX. Until the linked original has sold, the collector's part
 * is LAX's, marked as held for them; earlier batches never move. A batch is created collector
 * first, then artist, then LAX. LAX's prints (held ones included) go on sale straight away; the
 * artist and the collector offer theirs through sale authority, as for any run.
 */
export function createAddOpenEditionStockService(deps: { uow: EditionRunUnitOfWork }) {
  const { uow } = deps;

  async function apply(
    tx: EditionRunTx,
    input: {
      artworkId: string;
      run: EditionRunSpec;
      batch: StockBatchCommand;
      actorSubjectId: string;
    },
  ): Promise<AddStockResult> {
    if (!isOpenRun(input.run)) {
      throw new ShopDomainError("Prints can only be added to an open edition");
    }
    if (input.batch.custodyStatus === "stored" && !input.batch.storageLocation) {
      throw new ShopDomainError("Say where the printed stock is stored");
    }
    const { buyerCount, artistCount, laxCount } = input.batch;
    if (buyerCount + artistCount + laxCount > STOCK_BATCH_LIMIT) {
      throw new ShopDomainError(`Add at most ${STOCK_BATCH_LIMIT} prints at a time`);
    }
    const collector = buyerCount > 0 ? await tx.runs.findCollector(input.artworkId) : null;
    const counts = allocateOpenBatch(
      { buyer: buyerCount, artist: artistCount, lax: laxCount },
      { known: collector !== null },
    );
    const batch: EditionStockBatch = await tx.runs.addStockBatch({
      artworkId: input.artworkId,
      buyerCount: counts.buyer,
      artistCount: counts.artist,
      laxCount: counts.lax,
      heldForBuyerCount: counts.heldForBuyer,
      buyerPartyId: collector?.partyId ?? null,
      custodyStatus: input.batch.custodyStatus,
      storageLocation: input.batch.storageLocation,
      addedBySubjectId: input.actorSubjectId,
    });
    const laxRefs = laxStockRefs(batch);
    const laxPrintsOnSale =
      laxRefs.length > 0
        ? await tx.prints.authoriseLaxPrints({
            artworkId: input.artworkId,
            stockRefs: laxRefs,
            actorSubjectId: input.actorSubjectId,
          })
        : 0;
    await tx.audit.append({
      actorSubjectId: input.actorSubjectId,
      capability: CAPABILITY,
      action: "add_open_edition_stock",
      targetType: "shop_artwork",
      targetId: input.artworkId,
      afterJson: {
        batchId: batch.id,
        firstStockRef: batch.firstStockRef,
        quantity: batch.quantity,
        buyerCount: batch.buyerCount,
        artistCount: batch.artistCount,
        laxCount: batch.laxCount,
        heldForBuyerCount: batch.heldForBuyerCount,
        custodyStatus: batch.custodyStatus,
        storageLocation: batch.storageLocation,
      },
    });
    return {
      batchId: batch.id,
      firstStockRef: batch.firstStockRef,
      quantity: batch.quantity,
      buyerCount: batch.buyerCount,
      heldForBuyerCount: batch.heldForBuyerCount,
      laxPrintsOnSale,
    };
  }

  return {
    apply,

    add(
      command: StaffCommand & { artworkId: string; batch: StockBatchCommand },
    ): Promise<AddStockResult> {
      return uow.run((tx) =>
        withAdminIdempotency({
          tx,
          commandType: "edition_stock.add",
          idempotencyKey: command.idempotencyKey,
          actorSubjectId: command.actorSubjectId,
          requestPayload: command,
          run: async () => {
            const artwork = await tx.prints.lockArtwork(command.artworkId);
            if (!artwork) throw notFound("Artwork not found");
            const run = await tx.runs.getRun(command.artworkId);
            if (!run) throw new ShopDomainError("Prints can only be added to an open edition");
            // Stock is not one of the artwork's edited fields, so its version is left alone and
            // an open editor can still save.
            const result = await apply(tx, {
              artworkId: command.artworkId,
              run: run.spec,
              batch: command.batch,
              actorSubjectId: command.actorSubjectId,
            });
            // The batch changes the group's total and its collector / artist / LAX counts.
            await requestPrintGroupMirror(tx, artwork, result.quantity);
            return result;
          },
        }),
      );
    },
  };
}

export type AddOpenEditionStockService = ReturnType<typeof createAddOpenEditionStockService>;
