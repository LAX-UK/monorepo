"use client";

import { buttonVariants } from "@auction/ui/lax/button-variants";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

const MERGE_PARAM = "basketMerge";

type ShopTransientNoticesProps = {
  /** The notice for a basket merged into the account, drawn on the server. */
  merged: ReactNode;
  /** The notice for a merge that failed, drawn on the server. */
  failed: ReactNode;
};

/**
 * Shows the basket-merge notice the sign-in hand-off asks for. It sits in the root layout, so the
 * notices arrive as server-drawn elements (the kit's `Notice`, with its icons, adds no script):
 * only the choice between them and the close live here.
 */
export function ShopTransientNotices({ merged, failed }: ShopTransientNoticesProps) {
  const searchParams = useSearchParams();
  const basketMerge = searchParams.get(MERGE_PARAM);

  if (basketMerge === "merged") return merged;
  if (basketMerge === "failed") return failed;
  return null;
}

/** The close for a transient notice: drops the merge result from the address, which hides it. */
export function ShopTransientNoticeClose() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  function dismiss() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(MERGE_PARAM);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <button type="button" className={buttonVariants({ variant: "link" })} onClick={dismiss}>
      Close
    </button>
  );
}
