"use client";

import { MARKETING_PAGE_GUTTER_X } from "@auction/branding";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/lax/button";
import { useRef, useState } from "react";
import { headerChromeIconClass } from "../header/header-chrome-tone.js";
import { MarketingAccountSheet } from "../header/marketing-account-sheet.js";
import { MarketingChromeIconButton } from "../header/marketing-chrome-icon-button.js";
import { MarketingHeaderMegaNav } from "../header/marketing-header-mega-nav.js";
import { MarketingHeaderSearch } from "../header/marketing-header-search.js";
import { MarketingHeader } from "../header/marketing-header.js";
import { MarketingPhoneMenu } from "../header/marketing-phone-menu.js";
import { MarketingTopBarSlots } from "../header/marketing-top-bar-slots.js";
import { LaxFamilyBar } from "../lax-family-bar.js";
import { LaxLogo } from "../lax-logo.js";
import { MarketingAccountEntry } from "../marketing-account-entry.js";
import { MarketingCompactFooter } from "../marketing-compact-footer.js";
import { MarketingFooterSocials } from "../marketing-footer-socials.js";
import { MarketingFooter } from "../marketing-footer.js";
import { MarketingCloseIcon, MarketingMenuIcon } from "../marketing-icons.js";
import {
  KIT_ACCOUNT_MENU,
  KIT_COMPACT_LINKS,
  KIT_FAMILY_LINKS,
  KIT_FOOTER_COLUMNS,
  KIT_HELP_LINKS,
  KIT_NAV_SECTIONS,
  KIT_SEARCH_SUGGESTIONS,
  KIT_VIEWER,
} from "./kit-fixtures.js";
import { KitSection, KitState, openToSee } from "./kit-frame.js";

/**
 * The header is `position: fixed` and slides its top bar up as the page scrolls. A transformed
 * ancestor becomes its containing block, so the header and its mega nav panel draw inside this
 * frame rather than over the sheet, and the slide is switched off so the family bar stays in view.
 */
function HeaderFrame({ tall = false, children }: { tall?: boolean; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lax-card border border-lax-line">
      <div
        style={{ transform: "translateZ(0)" }}
        className={cn(
          "relative overflow-hidden bg-lax-page [&_header]:translate-y-0!",
          tall ? "h-[24rem]" : "h-44",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** lax shop's lockups, sized as the shop app's header does: the compact one on phones, the full one from 1024px. */
const Lockup = () => (
  <a href="#shop" aria-label="lax shop home" className="shrink-0">
    <span className="block lg:hidden">
      <LaxLogo kind="shop" className="[&_.lax-lockup]:h-7 [&_.lax-lockup]:w-auto" />
    </span>
    <span className="hidden lg:block">
      <LaxLogo
        kind="shop-exchange"
        className="[&_.lax-lockup]:h-[3.125rem] [&_.lax-lockup]:w-auto"
      />
    </span>
  </a>
);

/** The shared public header as lax shop assembles it, with fictional navigation. */
function ShopLikeHeader({ signedIn, overHero = false }: { signedIn: boolean; overHero?: boolean }) {
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <MarketingHeader
      testId={`kit-header-${signedIn ? "in" : "out"}${overHero ? "-hero" : ""}`}
      overHero={overHero}
      tooltipProvider
      containerClassName={cn(
        "mx-auto flex max-w-[var(--container-max,1440px)] flex-col",
        MARKETING_PAGE_GUTTER_X,
      )}
      rowClassName="flex h-14 items-center lg:h-[72px]"
      topBar={({ headerTone }) => (
        <LaxFamilyBar links={KIT_FAMILY_LINKS} tone={headerTone} helpLinks={KIT_HELP_LINKS} />
      )}
      drawer={({ menuOpen, setMenuOpen }) => (
        <MarketingPhoneMenu
          open={menuOpen}
          onOpenChange={setMenuOpen}
          resetKey="kit"
          lockup={<Lockup />}
          familyLinks={KIT_FAMILY_LINKS}
          sections={KIT_NAV_SECTIONS}
          isSectionActive={() => false}
          isLinkCurrent={() => false}
          helpLinks={KIT_HELP_LINKS}
          themeSlot={<span className="text-sm font-semibold">Theme</span>}
          returnFocusRef={menuButtonRef}
        />
      )}
    >
      {({ headerTone, menuOpen, setMenuOpen, setMegaOpen, searchOpen, setSearchOpen }) => {
        const search = {
          action: "#search",
          recentStorageKey: "kit-search-recent",
          suggestions: KIT_SEARCH_SUGGESTIONS,
          headerTone,
          open: searchOpen,
          onOpenChange: setSearchOpen,
        } as const;
        return (
          <MarketingHeaderMegaNav
            sections={KIT_NAV_SECTIONS}
            isSectionActive={() => false}
            resetKey="kit"
            headerTone={headerTone}
            panelId="kit-header-megamenu"
            onOpenChange={setMegaOpen}
            logo={<Lockup />}
            trailing={
              <MarketingTopBarSlots
                className="shrink-0 justify-end lg:[&>[data-slot=menu]]:hidden"
                searchField={<MarketingHeaderSearch variant="field" {...search} />}
                searchIcon={<MarketingHeaderSearch variant="icon" {...search} />}
                productAction={<Button variant="secondary">Basket (2)</Button>}
                account={
                  <MarketingAccountEntry
                    viewer={signedIn ? KIT_VIEWER : null}
                    signInHref="#sign-in"
                    createAccountHref="#create-account"
                    headerTone={headerTone}
                    {...(signedIn ? { menu: KIT_ACCOUNT_MENU } : {})}
                  />
                }
                menuButton={
                  <MarketingChromeIconButton
                    ref={menuButtonRef}
                    label={menuOpen ? "Close menu" : "Open menu"}
                    className={headerChromeIconClass(headerTone)}
                    aria-haspopup="dialog"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((open) => !open)}
                  >
                    {menuOpen ? <MarketingCloseIcon /> : <MarketingMenuIcon />}
                  </MarketingChromeIconButton>
                }
              />
            }
          />
        );
      }}
    </MarketingHeader>
  );
}

export function SheetChromeHeader() {
  return (
    <KitSection
      id="client-kit-chrome-header"
      title="MarketingHeader"
      description="The shared public header, assembled the way lax shop does it from fictional navigation: the family bar, the mega nav, search, the account entry and the menu button. The product's own basket link is only stood in for here. Each header is drawn inside a frame, and the menu button opens the phone drawer."
    >
      <KitState label={openToSee("Signed out, with mega nav and search")}>
        <HeaderFrame tall>
          <ShopLikeHeader signedIn={false} />
        </HeaderFrame>
      </KitState>
      <KitState label="Signed in">
        <HeaderFrame>
          <ShopLikeHeader signedIn />
        </HeaderFrame>
      </KitState>
      <KitState label="Family bar, current product">
        <LaxFamilyBar links={KIT_FAMILY_LINKS} helpLinks={KIT_HELP_LINKS} />
      </KitState>
      <KitState label="Family bar, over a photograph">
        <div className="rounded-lax-card bg-lax-fg px-4">
          <LaxFamilyBar links={KIT_FAMILY_LINKS} helpLinks={KIT_HELP_LINKS} tone="on-dark" />
        </div>
      </KitState>
    </KitSection>
  );
}

function PhoneMenuDemo() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={ref} onClick={() => setOpen(true)}>
        Open menu
      </Button>
      <MarketingPhoneMenu
        open={open}
        onOpenChange={setOpen}
        resetKey="kit"
        lockup={<Lockup />}
        familyLinks={KIT_FAMILY_LINKS}
        sections={KIT_NAV_SECTIONS}
        isSectionActive={() => false}
        isLinkCurrent={() => false}
        helpLinks={KIT_HELP_LINKS}
        shortcuts={[{ label: "Basket", href: "#basket", count: 2, countLabel: "items in basket" }]}
        shortcutsLabel="Shortcuts"
        themeSlot={<span className="text-sm font-semibold">Theme</span>}
        returnFocusRef={ref}
      />
    </>
  );
}

function AccountSheetDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open account sheet</Button>
      <MarketingAccountSheet
        open={open}
        onOpenChange={setOpen}
        title={KIT_VIEWER.displayName}
        description={KIT_VIEWER.email}
      >
        <ul className="m-0 list-none p-4">
          {KIT_ACCOUNT_MENU.items.map((item) => (
            <li key={item.href}>
              <a href={item.href} className="flex min-h-11 items-center text-sm">
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </MarketingAccountSheet>
    </>
  );
}

export function SheetChromeOverlays() {
  return (
    <KitSection
      id="client-kit-chrome-overlays"
      title="Phone menu and account sheet"
      description="The two overlays of the header below desktop width: the drawer from the menu button, and the account menu as a side sheet on a tablet. Both are drawn closed, because they cover the page."
    >
      <KitState label={openToSee("Phone drawer")}>
        <PhoneMenuDemo />
      </KitState>
      <KitState label={openToSee("Account sheet")}>
        <AccountSheetDemo />
      </KitState>
    </KitSection>
  );
}

export function SheetChromeFooter() {
  return (
    <KitSection
      id="client-kit-chrome-footer"
      title="Footers"
      description="The full footer on public pages, with link columns, social links and the copyright line; and the compact footer for pages with no room for it."
    >
      <KitState label="Footer">
        <div className="overflow-hidden rounded-lax-card border border-lax-line">
          <MarketingFooter
            logo={<Lockup />}
            columns={KIT_FOOTER_COLUMNS}
            socials={<MarketingFooterSocials product="shop" />}
            copyright="© 2026 Example Gallery Ltd"
            headingId="client-kit-footer-heading"
          />
        </div>
      </KitState>
      <KitState label="Compact footer">
        <MarketingCompactFooter copyright="© 2026 Example Gallery Ltd" links={KIT_COMPACT_LINKS} />
      </KitState>
    </KitSection>
  );
}
