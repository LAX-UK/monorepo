import { type AdminStockBatchBody, STOCK_BATCH_MAX } from "@auction/shop-contracts";
import { batchSummaryText, proposedBatch, stockRefLabel } from "./edition-run-form";

/*
 * The "Add prints" dialog of an open edition: how many, whether they are printed yet, and where
 * printed stock is kept. Who holds each print is not typed: the run's ratio apportions them
 * cumulatively with the prints already given in its current period, and the dialog shows the
 * result before staff confirm.
 */

export type OpenRatio = { buyer: number; artist: number; lax: number };

export type StockBatchFormValues = {
  quantityText: string;
  custody: "unprinted" | "stored";
  storageLocation: string;
};

export type StockBatchField = "quantity" | "storageLocation";

function whole(value: string): number | null {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

export function emptyStockBatchForm(): StockBatchFormValues {
  return { quantityText: "10", custody: "unprinted", storageLocation: "" };
}

/** The quantity typed, when it is a batch the API takes (1 to the limit). */
export function batchQuantity(values: StockBatchFormValues): number | null {
  const quantity = whole(values.quantityText);
  return quantity !== null && quantity >= 1 && quantity <= STOCK_BATCH_MAX ? quantity : null;
}

export function validateStockBatchForm(
  values: StockBatchFormValues,
): Partial<Record<StockBatchField, string>> {
  const errors: Partial<Record<StockBatchField, string>> = {};
  if (batchQuantity(values) === null) {
    errors.quantity = `Enter how many prints, 1 to ${STOCK_BATCH_MAX}`;
  }
  if (values.custody === "stored" && !values.storageLocation.trim()) {
    errors.storageLocation = "Say where the printed stock is stored";
  }
  return errors;
}

export function stockBatchBody(values: StockBatchFormValues): AdminStockBatchBody {
  return {
    quantity: whole(values.quantityText) ?? 0,
    custody: values.custody,
    ...(values.custody === "stored" ? { storageLocation: values.storageLocation.trim() } : {}),
  };
}

/**
 * Who the batch's prints will go to, as the API will apportion them: "10 prints: 4 buyer of the
 * original (held by LAX until the original sells), 4 artist, 2 LAX. Stock references OE-0031 to
 * OE-0040." Null while the quantity is not a batch.
 */
export function stockBatchSplitText(
  values: StockBatchFormValues,
  context: {
    ratio: OpenRatio;
    /** Prints already given in the run's current ratio period. */
    periodTotals: OpenRatio;
    nextStockRef: number;
    collectorKnown: boolean;
  },
): string | null {
  const quantity = batchQuantity(values);
  if (quantity === null) return null;
  const parts = proposedBatch(quantity, context.ratio, context.periodTotals);
  return batchSummaryText({
    quantity,
    buyer: parts.buyer,
    artist: parts.artist,
    lax: parts.lax,
    firstStockRef: context.nextStockRef,
    collectorKnown: context.collectorKnown,
  });
}

/** How many of the batch's prints are the buyer of the original's part (0 while not a batch). */
export function stockBatchBuyerPart(
  values: StockBatchFormValues,
  context: { ratio: OpenRatio; periodTotals: OpenRatio },
): number {
  const quantity = batchQuantity(values);
  return quantity === null ? 0 : proposedBatch(quantity, context.ratio, context.periodTotals).buyer;
}

/**
 * "LAX prints go on sale now; the artist's go on sale when they offer them." With a part for the
 * buyer of the original it also says what happens to it: they offer theirs once the original has
 * sold; until then LAX sells the prints it holds for them with its own. The split above already
 * says they are held until the original sells, so this does not repeat it.
 */
export function stockBatchOutcome(
  values: StockBatchFormValues,
  context: { ratio: OpenRatio; periodTotals: OpenRatio; collectorKnown: boolean },
): string | null {
  if (batchQuantity(values) === null) return null;
  const buyer = stockBatchBuyerPart(values, context);
  if (buyer === 0) {
    return "LAX prints go on sale now; the artist's go on sale when they offer them.";
  }
  return context.collectorKnown
    ? "LAX prints go on sale now; the artist and the buyer of the original offer theirs."
    : "LAX prints go on sale now, those held for the buyer of the original included; the artist's go on sale when they offer them.";
}

/** "Add 10 prints", the dialog's confirm button. */
export function addPrintsLabel(values: StockBatchFormValues): string {
  const quantity = whole(values.quantityText);
  if (quantity === null || quantity < 1) return "Add prints";
  return quantity === 1 ? "Add 1 print" : `Add ${quantity} prints`;
}

export { stockRefLabel };
