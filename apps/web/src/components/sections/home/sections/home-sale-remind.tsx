"use client";

import type { SaleFollowNames } from "@/components/sections/saleroom/sale-follow-names";
import { SaleroomFollowToggle } from "@/components/sections/saleroom/saleroom-follow-toggle";
import { fetchSaleFollowing } from "@/lib/data/http/sale-follow.client";
import { useEffect, useState } from "react";

type Props = { saleId: string; names: SaleFollowNames; saleHref: string; signedIn: boolean };

/**
 * "Remind me" on a coming-up sale: the sale page's own follow control, quiet (ghost, small) so
 * it sits in a sale row, and named for its sale. The home page is cached for everyone, so
 * whether this person already follows is read in the browser (the toggle restarts from
 * the answer when it arrives); signed out, the control leads to sign in and back.
 */
export function HomeSaleRemind({ saleId, names, saleHref, signedIn }: Props) {
  const [following, setFollowing] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    void fetchSaleFollowing(saleId, controller.signal).then((value) => {
      if (!controller.signal.aborted) setFollowing(value);
    });
    return () => controller.abort();
  }, [saleId, signedIn]);

  return (
    <SaleroomFollowToggle
      // Remount once the answer arrives, so the toggle starts from it.
      key={String(following)}
      saleId={saleId}
      initialFollowing={following}
      isAuthenticated={signedIn}
      loginNextPath={saleHref}
      label="Remind me"
      variant="ghost"
      size="sm"
      names={names}
    />
  );
}
