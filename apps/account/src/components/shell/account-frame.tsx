import { buildAccountFooterColumns } from "@/server/domain/account-footer.vm";
import type { SupportLinksVm } from "@/server/domain/account-links";
import type { AccountNavItemVm } from "@/server/domain/account-nav.vm";
import type { BackToProductVm } from "@/server/domain/origin-product";
import {
  FOCUS_RING,
  MARKETING_PAGE_GUTTER_X,
  legalOperatorSentence,
  siteCopyrightYear,
} from "@auction/branding";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  EssentialCookiesDialog,
  FOOTER_LEGAL,
  LaxFamilyBar,
  LaxLockup,
  MarketingBottomBarSpace,
  MarketingFooter,
} from "@auction/marketing-ui";
import { ButtonLink } from "@auction/ui/lax/button-link";
import type { ReactNode } from "react";
import { AccountAvatarMenu } from "./account-avatar-menu.client";
import { AccountBottomTabBar } from "./account-bottom-tab-bar.client";
import { AccountMenuSheet } from "./account-menu-sheet.client";
import { AccountNav } from "./account-nav.client";
import { AccountThemeToggle } from "./account-theme-toggle.client";
import type { AccountViewer } from "./account-viewer";
import { BackToProductLink } from "./back-to-product-link";

/**
 * The page widths, defined once. `narrow` is the column for forms and settings (Personal details,
 * Security, Privacy, Help, email change, delete account); `wide` is for pages that lay out cards or
 * tables side by side (Home, Portfolio, Money). `centred` is the single column used when there is
 * no menu (the error page and a signed-out 404).
 */
export const PAGE_WIDTH = {
  narrow: "max-w-3xl",
  wide: "max-w-5xl",
  centred: "mx-auto max-w-2xl",
} as const;
export type PageWidth = "narrow" | "wide";

/** Widest the header and page may grow on a large screen. */
const CONTAINER_MAX = "max-w-[1440px]";
/** The page gutters every lax product uses: 16px, then 24px from 768px and 40px from 1024px. */
const GUTTER = MARKETING_PAGE_GUTTER_X;
const CONTAINER = `mx-auto w-full ${CONTAINER_MAX} ${GUTTER}`;

export type AccountFrameProps = {
  /** The signed-in person; null on pages a signed-out visitor can reach. */
  viewer: AccountViewer | null;
  nav: AccountNavItemVm[];
  /** The lax top bar: the products, then lax account (current). */
  products: LaxFamilyLinkVm[];
  support: SupportLinksVm | null;
  /** The way back to the product the visitor came from; null when none is known. */
  backToProduct?: BackToProductVm | null;
  width?: PageWidth;
  /** A notice that applies to the whole account, shown above the page, such as a scheduled deletion. */
  notice?: ReactNode;
  children: ReactNode;
};

/**
 * The shell every page after sign-in wears, in the pattern of the other lax products: the lax top
 * bar, a compact lockup, a theme toggle and the avatar menu across the top, and the menu down the
 * left on desktop (a sheet opened from the header or the tab bar's More on a phone).
 */
export function AccountFrame({
  viewer,
  nav,
  products,
  support,
  backToProduct = null,
  width = "narrow",
  notice = null,
  children,
}: AccountFrameProps) {
  const showMenu = viewer !== null && nav.length > 0;
  return (
    <div className="flex min-h-screen flex-col bg-page-bg">
      <header className="border-b border-border-hairline bg-surface">
        <div className={`${CONTAINER} flex flex-col`}>
          <LaxFamilyBar links={products} />
          <div className="flex h-16 items-center gap-4 lg:h-[72px]">
            <a href="/" className="flex min-h-11 shrink-0 items-center rounded-sm">
              <LaxLockup kind="account" className="block text-logo-ink h-8 w-auto sm:h-10" />
            </a>
            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <AccountThemeToggle />
              {viewer ? (
                <>
                  <AccountAvatarMenu viewer={viewer} />
                  {showMenu ? (
                    <AccountMenuSheet viewer={viewer} items={nav} products={products} />
                  ) : null}
                </>
              ) : (
                <ButtonLink href="/api/auth/login?returnTo=/account" variant="primary">
                  Sign in
                </ButtonLink>
              )}
            </div>
          </div>
        </div>
      </header>
      {backToProduct ? (
        <nav aria-label="Back to product" className={`${CONTAINER} pt-4`}>
          <BackToProductLink product={backToProduct} />
        </nav>
      ) : null}
      <div className={`${CONTAINER} flex flex-1 gap-10 lg:gap-14`}>
        {showMenu ? (
          <aside className="hidden w-60 shrink-0 py-8 lg:block">
            <AccountNav items={nav} className="sticky top-8" />
          </aside>
        ) : null}
        <main
          id="main"
          className={`flex w-full min-w-0 flex-1 flex-col gap-8 py-8 sm:py-10 ${
            showMenu ? PAGE_WIDTH[width] : PAGE_WIDTH.centred
          }`}
        >
          {notice}
          {children}
        </main>
      </div>
      <MarketingFooter
        logo={
          <a
            href="/"
            aria-label="lax account home"
            className={`inline-flex rounded-sm ${FOCUS_RING}`}
          >
            <LaxLockup kind="account" className="block text-logo-ink h-9 w-auto" />
          </a>
        }
        columns={buildAccountFooterColumns(products, support)}
        copyright={accountCopyright()}
      />
      {/* The one place content reserves the docked tab bar's height (--lax-bottom-bar-space). */}
      <MarketingBottomBarSpace />
      {showMenu ? <AccountBottomTabBar items={nav} /> : null}
      <EssentialCookiesDialog productName={LAX_PRODUCT_NAMES.account} />
    </div>
  );
}

/** Who provides lax account, in the words every page of it uses. */
function accountCopyright(): string {
  return `© ${siteCopyrightYear()} lax. ${legalOperatorSentence("account")}`;
}

/**
 * The compact footer for the sign-in panel, which has no room for the full one: who provides lax
 * Account, then privacy and help (Bid publishes the policies that cover it).
 */
export function AccountFooter({ support }: { support: SupportLinksVm | null }) {
  return (
    <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 pb-8 text-xs text-on-surface-variant">
      <p className="m-0">{accountCopyright()}</p>
      {support ? (
        <nav aria-label="Legal and help" className="flex flex-wrap gap-x-6 gap-y-2">
          <a
            href={support.privacyPolicy}
            className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-on-surface"
          >
            {FOOTER_LEGAL.privacy}
          </a>
          <a
            href={support.helpCentre}
            className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-on-surface"
          >
            Help
          </a>
        </nav>
      ) : null}
    </footer>
  );
}
