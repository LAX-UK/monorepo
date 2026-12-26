import type { LotQuickLookVM } from "./types";

export type LotQuickLookEnrichment = Partial<
  Pick<
    LotQuickLookVM,
    | "artist"
    | "medium"
    | "images"
    | "estimateLabel"
    | "estimateValue"
    | "status"
    | "startTime"
    | "endTime"
    | "timeZone"
    | "currentBidLabel"
    | "currentBidValue"
    | "dimensions"
    | "minNextBidLabel"
    | "minNextBidValue"
    | "buyersPremiumHint"
    | "price"
    | "hasWinner"
    | "resultPending"
  >
>;
