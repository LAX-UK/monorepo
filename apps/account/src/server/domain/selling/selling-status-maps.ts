import { defineStatusMap } from "@auction/ui/lax/status-badge";

/** A seller's edition request once lax has answered it, keyed by the status Shop sends. */
export const REQUEST_OUTCOME_STATUSES = {
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Declined", tone: "danger" },
  cancelled: { label: "Withdrawn", tone: "neutral" },
} as const;

export const presentRequestOutcome = defineStatusMap(REQUEST_OUTCOME_STATUSES);

/** Whether an artwork is on sale, keyed by the sale state Shop sends. */
export const ARTWORK_SALE_STATUSES = {
  for_sale: { label: "For sale", tone: "success" },
  price_on_application: { label: "Price on request", tone: "success" },
  sold: { label: "Sold", tone: "neutral" },
} as const;

export const presentArtworkSale = defineStatusMap(ARTWORK_SALE_STATUSES);
