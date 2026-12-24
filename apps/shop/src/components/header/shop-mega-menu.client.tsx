"use client";

import {
  type ShopHeaderNavData,
  type ShopMegaMenuSection,
  buildShopMegaMenuSections,
} from "@/components/header/header-nav.config";
import { withShopMenuAsides } from "@/components/header/merge-shop-menu-asides";
import { shopMegaMenuSectionActive } from "@/components/header/shop-mega-menu-active";
import { MarketingHeaderMegaNav, type MarketingHeaderTone } from "@auction/marketing-ui";
import type { ReactNode } from "react";

const MEGAMENU_PANEL_ID = "shop-header-megamenu";

type ShopMegaMenuProps = {
  pathname: string;
  merchandiseEnabled?: boolean;
  navData?: ShopHeaderNavData | null;
  /** Server-drawn picture tiles by section id; a section without one stays a plain list. */
  asides?: Readonly<Record<string, ReactNode>>;
  headerTone?: MarketingHeaderTone;
  megaMenuResetKey?: string;
  onOpenChange?: (open: boolean) => void;
  onNavigate: () => void;
  leading: ReactNode;
  trailing: ReactNode;
};

export function ShopMegaMenu({
  pathname,
  merchandiseEnabled = false,
  navData = null,
  asides = {},
  headerTone = "on-light",
  megaMenuResetKey,
  onOpenChange,
  onNavigate,
  leading,
  trailing,
}: ShopMegaMenuProps) {
  const sections: ShopMegaMenuSection[] = withShopMenuAsides(
    buildShopMegaMenuSections(merchandiseEnabled, navData),
    asides,
  );
  return (
    <MarketingHeaderMegaNav
      sections={sections}
      isSectionActive={(section) => shopMegaMenuSectionActive(pathname, section)}
      resetKey={megaMenuResetKey ?? pathname}
      logo={leading}
      trailing={trailing}
      headerTone={headerTone}
      panelId={MEGAMENU_PANEL_ID}
      onPanelLinkClick={onNavigate}
      {...(onOpenChange ? { onOpenChange } : {})}
    />
  );
}
