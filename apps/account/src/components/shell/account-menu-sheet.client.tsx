"use client";

import type { AccountNavItemVm } from "@/server/domain/account-nav.vm";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  LaxFamilyMenuLinks,
  MarketingChromeIconButton,
  MarketingMenuIcon,
} from "@auction/marketing-ui";
import { Dialog } from "@auction/ui/lax/dialog";
import { useEffect, useState } from "react";
import { OPEN_ACCOUNT_MENU_EVENT } from "./account-menu-events";
import { AccountNav } from "./account-nav.client";
import type { AccountViewer } from "./account-viewer";
import { SignOutForm } from "./sign-out-form";

/**
 * The phone version of the left menu: a sheet opened from the header. It holds the person, the
 * same seven destinations, the other LAX products (the product bar is hidden on a phone) and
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
  // The phone tab bar's More tab opens this same sheet. The kit dialog returns focus to whatever
  // had it when it opened, so the More tab (or the header button) gets it back on close.
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
    return () => window.removeEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
  }, []);
  return (
    <>
      <MarketingChromeIconButton
        label="Open menu"
        className="lg:hidden"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <MarketingMenuIcon />
      </MarketingChromeIconButton>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        placement="side"
        title={viewer.displayName}
        description={viewer.name && viewer.email ? viewer.email : "LAX Account"}
      >
        <div className="flex flex-col gap-6">
          <AccountNav items={items} onNavigate={() => setOpen(false)} />
          <LaxFamilyMenuLinks
            links={products}
            onNavigate={() => setOpen(false)}
            className="border-t border-lax-line px-3 pt-4"
          />
          <SignOutForm />
        </div>
      </Dialog>
    </>
  );
}
