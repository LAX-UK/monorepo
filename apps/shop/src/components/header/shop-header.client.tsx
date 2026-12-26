"use client";

import {
  type ShopHeaderNavData,
  type ShopMegaMenuSection,
  buildShopPhoneMenuSections,
} from "@/components/header/header-nav.config";
import { ShopBottomBar } from "@/components/header/shop-bottom-bar.client";
import { ShopHeaderAccountUtility } from "@/components/header/shop-header-account-utility";
import { ShopHeaderBasketLink } from "@/components/header/shop-header-basket-link";
import { ShopHeaderSearch } from "@/components/header/shop-header-search.client";
import { shopMegaMenuSectionActive } from "@/components/header/shop-mega-menu-active";
import { ShopMegaMenu } from "@/components/header/shop-mega-menu.client";
import { SHOP_PHONE_MENU_COPY } from "@/content/header-copy";
import { shopStorefrontLoginHref } from "@/lib/shop-viewer-state";
import { FOCUS_RING, MARKETING_PAGE_GUTTER_X } from "@auction/branding";
import type { AccountChromeState, LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  LaxFamilyBar,
  LaxLogo,
  MarketingHeader,
  MarketingPhoneMenu,
  MarketingTopBarSlots,
} from "@auction/marketing-ui";
import {
  MarketingChromeIconButton,
  MarketingCloseIcon,
  MarketingMenuIcon,
  headerChromeIconClass,
} from "@auction/marketing-ui";
import { MarketingThemeToggle } from "@auction/marketing-ui/theme/marketing-theme-toggle";
import { cn } from "@auction/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** The Shop's own shortcuts in the phone menu: the basket with its count, then orders. */
export function buildShopPhoneShortcuts(basketCount: number) {
  const count = Number.isFinite(basketCount) ? Math.max(0, Math.floor(basketCount)) : 0;
  return [
    {
      label: SHOP_PHONE_MENU_COPY.basket,
      href: "/basket",
      count,
      countLabel: SHOP_PHONE_MENU_COPY.basketCountLabel,
    },
    { label: SHOP_PHONE_MENU_COPY.orders, href: "/account/orders" },
  ];
}

/** Help links on the right of the LAX top bar, and in the phone menu. */
export const SHOP_HELP_LINKS = [
  { label: "Delivery", href: "/delivery" },
  { label: "Returns", href: "/returns" },
  { label: "Help", href: "/help" },
] as const;

type ShopHeaderClientProps = {
  account: AccountChromeState;
  /** The LAX top bar: the products, then lax account. */
  familyLinks?: LaxFamilyLinkVm[];
  basketCount: number;
  /** An order needs the person, so the Account tab and entry show a dot. */
  accountNeedsAction?: boolean;
  merchandiseEnabled: boolean;
  navData?: ShopHeaderNavData | null;
  /**
   * The desktop menu's sections, composed on the server with the Editions and Artists picture
   * tiles in place, so no tile or merge code is sent to the browser. The phone menu keeps
   * building its own names-only list from `navData`.
   */
  desktopSections: readonly ShopMegaMenuSection[];
};

export function ShopHeaderClient({
  account,
  familyLinks = [],
  basketCount,
  accountNeedsAction = false,
  merchandiseEnabled,
  navData = null,
  desktopSections,
}: ShopHeaderClientProps) {
  const pathname = usePathname();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [megaMenuResetNonce, setMegaMenuResetNonce] = useState(0);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // The header closes its own menu and search on route change (resetKey); this closes the account menu.
  // biome-ignore lint/correctness/useExhaustiveDependencies: close the account menu when the route changes
  useEffect(() => {
    setAccountMenuOpen(false);
  }, [pathname]);

  const handleAccountMenuOpenChange = (open: boolean) => {
    setAccountMenuOpen(open);
    if (open) setMegaMenuResetNonce((nonce) => nonce + 1);
  };

  const homeLockup = (onClick?: () => void) => (
    <Link
      href="/"
      className={cn("shrink-0 rounded-sm", FOCUS_RING)}
      aria-label="lax shop home"
      {...(onClick ? { onClick } : {})}
    >
      <LaxLogo kind="shop" className="shop-header__logo shop-header__logo--compact" />
      <LaxLogo kind="shop-exchange" className="shop-header__logo shop-header__logo--full" />
    </Link>
  );

  // Every Shop page, the home page included, opens on the page surface, so the header is solid.
  return (
    <MarketingHeader
      testId="shop-header"
      tooltipProvider
      className="shop-header"
      containerClassName={cn(
        "mx-auto flex max-w-[var(--container-max,1440px)] flex-col",
        MARKETING_PAGE_GUTTER_X,
      )}
      rowClassName="flex h-14 items-center lg:h-[72px]"
      topBar={({ headerTone }) => (
        <LaxFamilyBar links={familyLinks} tone={headerTone} helpLinks={SHOP_HELP_LINKS} />
      )}
      after={({ setSearchOpen }) => (
        <ShopBottomBar
          pathname={pathname}
          basketCount={basketCount}
          accountNeedsAction={accountNeedsAction}
          viewer={
            account.kind === "authenticated"
              ? { displayName: account.displayName, email: account.email }
              : null
          }
          signInHref={shopStorefrontLoginHref(pathname || "/")}
          onSearch={() => setSearchOpen(true)}
        />
      )}
      resetKey={pathname}
      drawer={({ menuOpen, setMenuOpen }) => (
        <MarketingPhoneMenu
          open={menuOpen}
          onOpenChange={setMenuOpen}
          resetKey={pathname}
          lockup={homeLockup(() => setMenuOpen(false))}
          familyLinks={familyLinks}
          sections={buildShopPhoneMenuSections(merchandiseEnabled, navData)}
          isSectionActive={(section) => shopMegaMenuSectionActive(pathname, section)}
          isLinkCurrent={(href) => pathname === href || pathname.startsWith(`${href}/`)}
          helpLinks={SHOP_HELP_LINKS}
          shortcuts={buildShopPhoneShortcuts(basketCount)}
          shortcutsLabel={SHOP_PHONE_MENU_COPY.shortcutsLabel}
          returnFocusRef={menuButtonRef}
          themeSlot={
            <>
              <span className="font-label text-sm font-semibold text-on-surface-variant">
                Theme
              </span>
              <MarketingThemeToggle />
            </>
          }
        />
      )}
    >
      {({
        headerTone,
        headerRef,
        menuOpen,
        setMenuOpen,
        setMegaOpen,
        searchOpen,
        setSearchOpen,
      }) => {
        const closeMenu = () => setMenuOpen(false);
        const searchProps = {
          headerTone,
          open: searchOpen,
          onOpenChange: setSearchOpen,
        } as const;
        return (
          <ShopMegaMenu
            pathname={pathname}
            sections={desktopSections}
            headerTone={headerTone}
            megaMenuResetKey={`${pathname}:${megaMenuResetNonce}`}
            onOpenChange={(open) => {
              setMegaOpen(open);
              if (open) setAccountMenuOpen(false);
            }}
            onNavigate={closeMenu}
            leading={homeLockup()}
            trailing={
              <MarketingTopBarSlots
                className="shrink-0 justify-end lg:[&>[data-slot=menu]]:hidden"
                searchField={<ShopHeaderSearch variant="field" {...searchProps} />}
                searchIcon={<ShopHeaderSearch variant="icon" {...searchProps} />}
                productAction={
                  <div className="flex items-center gap-1 lg:gap-3">
                    <div className="hidden lg:flex">
                      <MarketingThemeToggle headerTone={headerTone} />
                    </div>
                    <ShopHeaderBasketLink
                      itemCount={basketCount}
                      headerTone={headerTone}
                      onNavigate={closeMenu}
                    />
                  </div>
                }
                account={
                  <div
                    data-testid="shop-header-desktop-account"
                    onPointerDownCapture={() => {
                      const megaTriggerExpanded = headerRef.current?.querySelector(
                        '[aria-controls="shop-header-megamenu"][aria-expanded="true"]',
                      );
                      if (megaTriggerExpanded) setMegaMenuResetNonce((nonce) => nonce + 1);
                    }}
                  >
                    <ShopHeaderAccountUtility
                      account={account}
                      headerTone={headerTone}
                      attention={accountNeedsAction}
                      open={accountMenuOpen}
                      onOpenChange={handleAccountMenuOpenChange}
                    />
                  </div>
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
