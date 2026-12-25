import "server-only";

import { getPublicPageCover } from "@/lib/data/http/page-covers.server";
import type { MenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import { composeMenuSellPromo } from "@/lib/marketing/menu-sell-promo.composer";
import { cache } from "react";

/**
 * The Sell menu's promo, once per request; `null` means Sell stays the plain list. The read is
 * the page covers' own, in their 60 s window and under their tag, so a staff save clears it.
 */
export const loadCachedMenuSellPromo = cache(
  (): Promise<MenuSellPromo | null> => composeMenuSellPromo(getPublicPageCover),
);
