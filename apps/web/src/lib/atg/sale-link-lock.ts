import { type AtgSaleSyncView, canPushOrPublishSaleOnAtg } from "@auction/types";

/**
 * Why a sale cannot be given a lax auctions link, or null when it can. The API refuses the same
 * sales; clearing an existing link is allowed either way.
 */
export function saleLinkLockReason(
  view: Pick<AtgSaleSyncView, "sellingPlatform" | "saleCancelled">,
): string | null {
  if (view.saleCancelled) return "A cancelled sale cannot have a lax auctions link.";
  if (!canPushOrPublishSaleOnAtg(view.sellingPlatform)) {
    return "This sale is bid on lax bid, so it has no lax auctions link.";
  }
  return null;
}
