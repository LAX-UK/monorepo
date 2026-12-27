"use client";

import { type AccountNavItemVm, activeAccountNavId } from "@/server/domain/account-nav.vm";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  MarketingChromeIconButton,
  MarketingCloseIcon,
  MarketingMenuIcon,
  MarketingPhoneMenu,
} from "@auction/marketing-ui";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AccountHomeLink } from "./account-home-link";
import { OPEN_ACCOUNT_MENU_EVENT } from "./account-menu-events";
import { AccountThemeToggle } from "./account-theme-toggle.client";

/**
 * The phone menu, the kit's one drawer: the lax top bar row, the destinations, Help (as in the other phone menus) and
 * the theme toggle. The header button opens it, and so does the tab bar's More tab. Sign out stays in the
 * account menu, which the header keeps on every screen size.
 */
export function AccountPhoneMenu({
  items,
  products,
}: {
  items: AccountNavItemVm[];
  products: LaxFamilyLinkVm[];
}) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
    return () => window.removeEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
  }, []);
  const active = activeAccountNavId(pathname, items);
  return (
    <>
      <MarketingChromeIconButton
        ref={buttonRef}
        label={open ? "Close menu" : "Open menu"}
        className="lg:hidden"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {open ? <MarketingCloseIcon /> : <MarketingMenuIcon />}
      </MarketingChromeIconButton>
      <MarketingPhoneMenu
        open={open}
        onOpenChange={setOpen}
        resetKey={pathname}
        lockup={<AccountHomeLink onNavigate={() => setOpen(false)} />}
        familyLinks={products}
        sections={items
          .filter((item) => item.id !== "help")
          .map((item) => ({
            id: item.id,
            label: item.label,
            items: [],
            linkHref: item.href,
          }))}
        isSectionActive={(section) => section.id === active}
        helpLinks={items
          .filter((item) => item.id === "help")
          .map((item) => ({ label: item.label, href: item.href }))}
        returnFocusRef={buttonRef}
        themeSlot={
          <>
            <span className="font-label text-sm font-semibold text-on-surface-variant">Theme</span>
            <AccountThemeToggle />
          </>
        }
      />
    </>
  );
}
