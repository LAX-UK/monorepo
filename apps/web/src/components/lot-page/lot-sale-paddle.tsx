"use client";

import { useLotPageViewContext } from "@/components/lot-page/lot-page-view-context";
import { PaddleLine } from "@/components/sections/saleroom/paddle-line";

/**
 * Under the bid area: "Your paddle for this sale: 147", once the person holds one. The number is
 * their own, read for the account they act as (`/lots/:id/me`), so the cached page never carries
 * it; with no paddle yet the line is simply absent and the first bid brings it.
 */
export function LotSalePaddle() {
  const { viewer } = useLotPageViewContext();
  // The region stays in the page so that the line appearing after a first bid is announced, once.
  return (
    <div aria-live="polite">
      {viewer.salePaddle === null ? null : (
        <p className="m-0 mt-3 text-lax-13 leading-5 text-lax-muted">
          <PaddleLine paddle={viewer.salePaddle} />
        </p>
      )}
    </div>
  );
}
