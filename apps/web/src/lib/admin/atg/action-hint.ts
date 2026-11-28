import type { AtgSaleSyncView } from "@auction/types";

/** The one sentence under the ATG tab's title: where the sale is and what staff can do next. */
export function actionHint(view: AtgSaleSyncView): string {
  if (view.sellingPlatform === "lax") {
    return "Published on lax.bid. Unpublish it on the sale overview to move bidding to ATG.";
  }
  if (view.remoteStatus === "closed") {
    return "The ATG auction is closed, so nothing more can be sent. Results keep updating for 7 days after closing.";
  }
  if (view.saleCancelled) {
    return view.linked
      ? "This sale is cancelled in LAX, so it can't be pushed or published. Close the ATG auction if it is still open."
      : "This sale is cancelled in LAX, so it can't be sent to ATG.";
  }
  if (!view.linked) {
    return "Pushing creates the auction on ATG as a draft. Bidders only see it after you publish.";
  }
  if (view.remoteStatus === "published") {
    return "Live on ATG. Catalogue changes in LAX re-sync automatically within a few minutes. Once a lot has bids, ATG won't accept changes to its description, reserve, estimates or opening price.";
  }
  if (view.approvedAt) {
    return "On ATG as a draft, approved by ATG staff. Publish when you are ready. Changes in LAX re-sync automatically.";
  }
  return "On ATG as a draft, awaiting ATG approval. Ask ATG staff to approve it in Toolbox, then publish. Changes in LAX re-sync automatically.";
}
