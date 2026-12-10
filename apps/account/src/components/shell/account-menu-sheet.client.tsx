"use client";

import type { AccountNavItemVm } from "@/server/domain/account-nav.vm";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  LaxFamilyMenuLinks,
  MarketingChromeIconButton,
  MarketingMenuIcon,
} from "@auction/marketing-ui";
import { Drawer, DrawerDescription, DrawerTitle } from "@auction/ui/lax/drawer";
import { useEffect, useState } from "react";
import { AccountAvatar } from "./account-avatar";
import { OPEN_ACCOUNT_MENU_EVENT } from "./account-menu-events";
import { AccountNav } from "./account-nav.client";
import type { AccountViewer } from "./account-viewer";
import { SignOutForm } from "./sign-out-form";

/**
 * The phone version of the left menu: a drawer opened from the header. It holds the person, the
 * same seven destinations, the other lax products (the product bar is hidden on a phone) and
 * Sign out. It closes when a destination is chosen.
 */
export function AccountMenuSheet({
  viewer,
  items,
  products,
}: {
  viewer: AccountViewer;
  items: AccountNavItemVm[];
  products: LaxFamilyLinkVm[];
}) {
  const [open, setOpen] = useState(false);
  // The phone tab bar's More tab opens this same menu. Focus goes back to whatever opened it; the
  // drawer waits a frame when that is the More tab, which stays inert until the menu has gone.
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
    return () => window.removeEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
  }, []);
  return (
    <Drawer
      open={open}
      onOpenChange={setOpen}
      side="left"
      trigger={
        <MarketingChromeIconButton label="Open menu" className="lg:hidden">
          <MarketingMenuIcon />
        </MarketingChromeIconButton>
      }
      // Account paints its chrome with its own surface tokens, as the rest of its shell does.
      className="border-outline-variant/20 bg-surface shadow-lg"
      overlayClassName="bg-black/40"
      header={
        <div className="flex items-center gap-3 pr-10">
          <AccountAvatar viewer={viewer} className="size-11" textClassName="text-sm" />
          <div className="min-w-0">
            <DrawerTitle className="truncate text-sm">{viewer.displayName}</DrawerTitle>
            <DrawerDescription className="truncate text-xs">
              {viewer.name && viewer.email ? viewer.email : LAX_PRODUCT_NAMES.account}
            </DrawerDescription>
          </div>
        </div>
      }
      footer={<SignOutForm />}
    >
      <AccountNav items={items} onNavigate={() => setOpen(false)} />
      <LaxFamilyMenuLinks
        links={products}
        onNavigate={() => setOpen(false)}
        className="border-t border-border-hairline px-3 pt-4"
      />
    </Drawer>
  );
}
