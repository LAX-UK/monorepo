import {
  type StatusBadgeTone,
  type StatusPresentation,
  defineStatusMap,
} from "@auction/ui/lax/status-badge";

/** Account never draws the pulsing live dot, so its statuses never use the `live` tone or flag. */
export type AccountStatusTone = Exclude<StatusBadgeTone, "live">;
export type AccountStatusPresentation = Omit<StatusPresentation, "tone" | "live"> & {
  tone: AccountStatusTone;
};

function defineAccountStatusMap<T extends string>(
  map: Readonly<Record<T, AccountStatusPresentation>>,
): (status: string) => AccountStatusPresentation {
  return defineStatusMap(map) as (status: string) => AccountStatusPresentation;
}

/** The statuses Shop sends for a seller's edition request once lax has answered it. */
export type KnownRequestOutcomeStatus = "approved" | "rejected" | "cancelled";

/** A seller's edition request once lax has answered it, keyed by the status Shop sends. */
export const REQUEST_OUTCOME_STATUSES = {
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Declined", tone: "danger" },
  cancelled: { label: "Withdrawn", tone: "neutral", shape: "check" },
} as const satisfies Record<KnownRequestOutcomeStatus, StatusPresentation>;

export const presentRequestOutcome = defineAccountStatusMap(REQUEST_OUTCOME_STATUSES);

/** The sale states Shop sends for an artwork. */
export type KnownArtworkSaleStatus = "for_sale" | "price_on_application" | "sold";

/** Whether an artwork is on sale, keyed by the sale state Shop sends. */
export const ARTWORK_SALE_STATUSES = {
  for_sale: { label: "For sale", tone: "success", shape: "dot" },
  price_on_application: { label: "Price on request", tone: "success", shape: "dot" },
  sold: { label: "Sold", tone: "neutral", shape: "check" },
} as const satisfies Record<KnownArtworkSaleStatus, StatusPresentation>;

export const presentArtworkSale = defineAccountStatusMap(ARTWORK_SALE_STATUSES);
