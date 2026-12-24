"use client";

import type { ShopMegaMenuSection } from "@/components/header/header-nav.config";
import { shopMegaMenuSectionActive } from "@/components/header/shop-mega-menu-active";
import { MarketingHeaderMegaNav, type MarketingHeaderTone } from "@auction/marketing-ui";
import type { ReactNode } from "react";

const MEGAMENU_PANEL_ID = "shop-header-megamenu";

type ShopMegaMenuProps = {
  pathname: string;
  /** The desktop sections, with the server-drawn picture tiles already in place. */
  sections: readonly ShopMegaMenuSection[];
  headerTone?: MarketingHeaderTone;
  megaMenuResetKey?: string;
  onOpenChange?: (open: boolean) => void;
  onNavigate: () => void;
  leading: ReactNode;
  trailing: ReactNode;
};

export function ShopMegaMenu({
  pathname,
  sections,
  headerTone = "on-light",
  megaMenuResetKey,
  onOpenChange,
  onNavigate,
  leading,
  trailing,
}: ShopMegaMenuProps) {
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
