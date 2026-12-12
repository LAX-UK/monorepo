"use client";

import { BidHeaderLockup } from "@/components/layout/bid-header-lockup";
import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { megaMenuSectionActive, utilityNav } from "@/components/layout/header-nav-config";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { linkIsCurrent } from "@/lib/nav/is-current";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import { MarketingPhoneMenu } from "@auction/marketing-ui/header/marketing-phone-menu";
import { type RefObject, useMemo } from "react";

export type BidPhoneMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname: string;
  searchParams: Pick<URLSearchParams, "get"> | null;
  sections: MegaMenuSection[];
  /** The other LAX products and LAX Account, which the hidden top bar would show. */
  familyLinks?: readonly LaxFamilyLinkVm[];
  /** The menu button; focus returns here when the menu closes. */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * The phone menu has no pictures: a section's featured names come first, then its links, as a
 * plain list.
 */
function toPhoneSections(sections: readonly MegaMenuSection[]): MegaMenuSection[] {
  return sections.map(({ featuredLinks, aside: _aside, ...section }) =>
    featuredLinks?.length ? { ...section, items: [...featuredLinks, ...section.items] } : section,
  );
}

/**
 * Bid's phone menu: lockup and Close, the LAX top bar row, the main navigation, the help links
 * (About us, Contact us, FAQ) and Theme last. No search and no account: those have their own
 * place in the bars.
 */
export function BidPhoneMenu({
  open,
  onOpenChange,
  pathname,
  searchParams,
  sections,
  familyLinks = [],
  returnFocusRef,
}: BidPhoneMenuProps) {
  const searchKey = searchParams == null ? "" : searchParams.toString();
  const phoneSections = useMemo(() => toPhoneSections(sections), [sections]);
  return (
    <MarketingPhoneMenu
      open={open}
      onOpenChange={onOpenChange}
      resetKey={`${pathname}:${searchKey}`}
      lockup={<BidHeaderLockup onNavigate={() => onOpenChange(false)} />}
      familyLinks={familyLinks}
      sections={phoneSections}
      isSectionActive={(section) => megaMenuSectionActive(pathname, section)}
      isLinkCurrent={(href) => linkIsCurrent(pathname, href)}
      helpLinks={utilityNav}
      themeSlot={
        <>
          <span className="font-label text-xs font-semibold text-on-surface-variant">Theme</span>
          <ThemeToggle />
        </>
      }
      {...(returnFocusRef ? { returnFocusRef } : {})}
    />
  );
}
