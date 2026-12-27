"use client";

import { type AccountNavItemVm, activeAccountNavId } from "@/server/domain/account-nav.vm";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  MarketingChromeIconButton,
  MarketingCloseIcon,
  MarketingMenuIcon,
  MarketingPhoneMenu,
} from "@auction/marketing-ui";
import { MarketingThemeToggle } from "@auction/marketing-ui/theme/marketing-theme-toggle";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AccountHomeLink } from "./account-home-link";
import { OPEN_ACCOUNT_MENU_EVENT } from "./account-menu-events";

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
  // Where focus goes back to on close: the header button, or what asked for the menu (the tab
  // bar's More, which stays inert until the menu has gone, so focus waits for it).
  const returnRef = useRef<HTMLElement | null>(null);
  const tabOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const show = () => {
      tabOpener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      returnRef.current = null;
      setOpen(true);
    };
    window.addEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
    return () => window.removeEventListener(OPEN_ACCOUNT_MENU_EVENT, show);
  }, []);
  useEffect(() => {
    const target = tabOpener.current;
    if (open || !target) return;
    tabOpener.current = null;
    let frames = 0;
    const focusWhenReady = () => {
      if (target.isConnected && !target.closest("[inert]")) target.focus({ preventScroll: true });
      else if (frames++ < 10) requestAnimationFrame(focusWhenReady);
    };
    requestAnimationFrame(focusWhenReady);
  }, [open]);
  const active = activeAccountNavId(pathname, items);
  return (
    <>
      <MarketingChromeIconButton
        ref={buttonRef}
        label={open ? "Close menu" : "Open menu"}
        className="lg:hidden"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          tabOpener.current = null;
          returnRef.current = buttonRef.current;
          setOpen((was) => !was);
        }}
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
        returnFocusRef={returnRef}
        themeSlot={
          <>
            <span className="font-label text-sm font-semibold text-on-surface-variant">Theme</span>
            <MarketingThemeToggle />
          </>
        }
      />
    </>
  );
}
