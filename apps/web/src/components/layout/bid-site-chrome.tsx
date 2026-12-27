import { AnnouncerProvider } from "@/components/layout/announcer";
import { BidBottomTabBar } from "@/components/layout/bid-bottom-tab-bar";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import {
  loadBidCrossProductFooterLinks,
  loadBidFamilyLinks,
  loadBidProductDirectoryLinks,
} from "@/lib/ecosystem/product-directory.server";
import { MarketingHeaderTitleProvider } from "@/lib/marketing/marketing-header-title-context";
import { loadCachedMegaMenu } from "@/lib/marketing/mega-menu-sections.server";
import { NavActivityProvider } from "@/lib/marketing/nav-activity-context";
import { loadNavActivity } from "@/lib/marketing/nav-activity.server";
import { MarketingBottomBarSpace } from "@auction/marketing-ui/marketing-bottom-tab-bar";
import { LaxDensityProvider } from "@auction/ui/lax/density";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { type ReactNode, ViewTransition } from "react";

type BidSiteChromeProps = {
  /** Wraps the header and page in site-wide extras (quick look, hotkeys, palette, toasts). */
  wrap?: (content: ReactNode) => ReactNode;
  /**
   * Wraps the page in the site's single main landmark (the skip link's target). Pages that bring
   * their own main, such as the account workspace, leave it off.
   */
  mainLandmark?: boolean;
  children: ReactNode;
};

/**
 * The public lax.bid frame: the LAX top bar and Bid header, the page, then the Bid footer.
 * The marketing pages and a personal client's account pages share it, so they read as one site.
 * On phones it also carries the docked tab bar (public pages only) and reserves its space once,
 * after the footer. The frame sets the client density, so kit controls are 36px on a desktop and 44px on a phone.
 *
 * A page change is one content cross-fade: the page sits in a `<ViewTransition>` that does nothing
 * by default (`default="none"`) and fades only when its content changes (`update`), so the header,
 * the tab bar and the footer never take part. Timing and reduced motion are in `marketing-header.css`.
 */
export async function BidSiteChrome({
  wrap = (content) => content,
  mainLandmark = false,
  children,
}: BidSiteChromeProps) {
  const [
    {
      sections: nav,
      artists: menuArtists,
      auctions: menuAuctions,
      results: menuResults,
      sellPromo: menuSellPromo,
    },
    navActivity,
  ] = await Promise.all([loadCachedMegaMenu(), loadNavActivity()]);
  const laxProductLinks = loadBidProductDirectoryLinks();
  const crossProductFooterLinks = loadBidCrossProductFooterLinks();
  const familyLinks = loadBidFamilyLinks();

  return (
    <LaxDensityProvider density="client">
      <AnnouncerProvider>
        <div {...laxDensityAttributes("client")} data-bid-site="">
          <div className="overflow-x-clip">
            <NavActivityProvider activity={navActivity}>
              <MarketingHeaderTitleProvider>
                {wrap(
                  <>
                    <SiteHeader
                      nav={nav}
                      menuArtists={menuArtists}
                      menuAuctions={menuAuctions}
                      menuResults={menuResults}
                      menuSellPromo={menuSellPromo}
                      laxProductLinks={laxProductLinks}
                      familyLinks={familyLinks}
                    />
                    <ViewTransition default="none" update="lax-page">
                      {mainLandmark ? <main id="main-content">{children}</main> : children}
                    </ViewTransition>
                  </>,
                )}
              </MarketingHeaderTitleProvider>
            </NavActivityProvider>
          </div>
          <SiteFooter crossProductLinks={crossProductFooterLinks} />
          {/* The one place the docked tab bar's space is reserved: the end of the page, on the
              footer's own grey so the page never ends on a white strip. */}
          <div className="bg-lax-footer-bg">
            <MarketingBottomBarSpace />
          </div>
          <BidBottomTabBar />
        </div>
      </AnnouncerProvider>
    </LaxDensityProvider>
  );
}
