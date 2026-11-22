import { type AdminStockBatchBody, STOCK_BATCH_MAX } from "@auction/shop-contracts";
import { proposedBatch, stockRefLabel } from "./edition-run-form";

/*
 * The "Add prints" dialog of an open edition: how many, how they divide between the buyer of the
 * original (the collector), the artist and LAX (proposed from the run's ratio, changeable),
 * whether they are printed yet, and where printed stock is kept.
 */

export type OpenRatio = { buyer: number; artist: number; lax: number };

export type StockBatchFormValues = {
  quantityText: string;
  buyerText: string;
  artistText: string;
  laxText: string;
  /** False until staff change a count by hand; until then the split follows the quantity. */
  splitEdited: boolean;
  custody: "unprinted" | "stored";
  storageLocation: string;
};

export type StockBatchField = "quantity" | "split" | "storageLocation";

function whole(value: string): number | null {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

export function emptyStockBatchForm(ratio: OpenRatio): StockBatchFormValues {
  return withQuantity(
    {
      quantityText: "",
      buyerText: "",
      artistText: "",
      laxText: "",
      splitEdited: false,
      custody: "unprinted",
      storageLocation: "",
    },
    "10",
    ratio,
  );
}

/** Typing how many re-proposes the split from the ratio until staff change it themselves. */
export function withQuantity(
  values: StockBatchFormValues,
  quantityText: string,
  ratio: OpenRatio,
): StockBatchFormValues {
  const quantity = whole(quantityText);
  if (values.splitEdited || quantity === null || quantity > STOCK_BATCH_MAX) {
    return { ...values, quantityText };
  }
  const split = proposedBatch(quantity, ratio);
  return {
    ...values,
    quantityText,
    buyerText: String(split.buyer),
    artistText: String(split.artist),
    laxText: String(split.lax),
  };
}

export function validateStockBatchForm(
  values: StockBatchFormValues,
): Partial<Record<StockBatchField, string>> {
  const errors: Partial<Record<StockBatchField, string>> = {};
  const quantity = whole(values.quantityText);
  if (quantity === null || quantity < 1 || quantity > STOCK_BATCH_MAX) {
    errors.quantity = `Enter how many prints, 1 to ${STOCK_BATCH_MAX}`;
  } else {
    const counts = [values.buyerText, values.artistText, values.laxText].map(whole);
    if (counts.some((count) => count === null)) {
      errors.split = "Enter whole numbers of prints, 0 or more";
    } else if (counts.reduce((sum: number, count) => sum + (count ?? 0), 0) !== quantity) {
      errors.split = `The buyer's, artist's and LAX's prints must add up to ${quantity}`;
    }
  }
  if (values.custody === "stored" && !values.storageLocation.trim()) {
    errors.storageLocation = "Say where the printed stock is stored";
  }
  return errors;
}

export function stockBatchBody(values: StockBatchFormValues): AdminStockBatchBody {
  return {
    buyerCount: whole(values.buyerText) ?? 0,
    artistCount: whole(values.artistText) ?? 0,
    laxCount: whole(values.laxText) ?? 0,
    custody: values.custody,
    ...(values.custody === "stored" ? { storageLocation: values.storageLocation.trim() } : {}),
  };
}

/**
 * "Creates OE-0041 to OE-0050. LAX prints go on sale now; the artist's go on sale when they offer
 * them." With a collector's part it also says who gets it: the buyer of the original once the
 * original has sold, or LAX, holding it for them, until then.
 */
export function stockBatchOutcome(
  values: StockBatchFormValues,
  nextStockRef: number,
  collectorKnown = false,
): string | null {
  const quantity = whole(values.quantityText);
  if (quantity === null || quantity < 1) return null;
  const range =
    quantity === 1
      ? stockRefLabel(nextStockRef)
      : `${stockRefLabel(nextStockRef)} to ${stockRefLabel(nextStockRef + quantity - 1)}`;
  const buyer = whole(values.buyerText) ?? 0;
  const collector =
    buyer === 0
      ? ""
      : collectorKnown
        ? " The buyer of the original offers theirs."
        : ` The original has not sold, so LAX holds the buyer's ${buyer === 1 ? "print" : `${buyer} prints`} and sells them with its own.`;
  return `Creates ${range}. LAX prints go on sale now; the artist's go on sale when they offer them.${collector}`;
}

/** "Add 10 prints", the dialog's confirm button. */
export function addPrintsLabel(values: StockBatchFormValues): string {
  const quantity = whole(values.quantityText);
  if (quantity === null || quantity < 1) return "Add prints";
  return quantity === 1 ? "Add 1 print" : `Add ${quantity} prints`;
}
