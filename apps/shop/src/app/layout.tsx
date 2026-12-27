import { ShopSmoothScroll } from "@/components/layout/shop-smooth-scroll.client";
import { ShopFooter } from "@/components/shop-footer";
import { ShopHeader } from "@/components/shop-header";
import {
  ShopTransientNoticeClose,
  ShopTransientNotices,
} from "@/components/shop-transient-notices.client";
import { SilentSignInNotice } from "@/components/silent-sign-in-notice.client";
import { SHOP_POLICY_PATHS } from "@/content/policies/shop-policy-status";
import {
  isShopIndexingAllowed,
  loadShopCrossProductFooterLinks,
  loadShopStorefrontBaseUrl,
} from "@/lib/ecosystem/product-directory.server";
import { resolveShopSilentFedcmBootstrapProps } from "@/lib/fedcm/resolve-silent-fedcm-props.server";
import { ShopSilentFedcmBootstrap } from "@/lib/fedcm/silent-fedcm-bootstrap.client";
import { loadShopCatalogueImageOrigins } from "@/lib/media/catalogue-image.server";
import { loadLinkableShopPolicies } from "@/lib/policies/shop-policy-publication.server";
import { NOINDEX_ROBOTS } from "@/lib/seo/shop-indexing";
import { toShopFooterAccountState } from "@/lib/shop-footer-account-state";
import { shopIdentityUrl } from "@/lib/shop-identity.server";
import { loadShopViewerState } from "@/lib/shop-viewer-state.server";
import {
  LAX_LANG,
  LAX_PRODUCT_NAMES,
  laxFaviconMetadataIcons,
  laxOpenGraph,
  laxViewport,
  productTitleTemplate,
} from "@auction/branding";
import { EssentialCookiesDialog, MarketingBottomBarSpace } from "@auction/marketing-ui";
import { MarketingOfflineBanner } from "@auction/marketing-ui/connectivity/marketing-offline-banner";
import { LAX_THEME_COOKIE, parseLaxTheme } from "@auction/marketing-ui/theme/lax-theme";
import { MarketingThemeScript } from "@auction/marketing-ui/theme/marketing-theme-script";
import { CatalogueImageProvider } from "@auction/shop-portal/react";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { Notice } from "@auction/ui/lax/notice";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import "./account.css";
import "./orders.css";
import "./commerce.css";
import { montserrat, outfit } from "./fonts";
import "./base.css";
import "./catalogue.css";
import "./edition-card.css";
import "./footer.css";
import "./header.css";
import "./home.css";
import "./product.css";
import "./release-alerts.css";
import "./edition-page.css";
import "./state.css";
import "./elements.css";

export const generateMetadata = (): Metadata => ({
  metadataBase: loadShopStorefrontBaseUrl(),
  ...(isShopIndexingAllowed() ? {} : { robots: NOINDEX_ROBOTS }),
  title: productTitleTemplate("shop"),
  description: "London Art Exchange — collect contemporary art editions.",
  icons: laxFaviconMetadataIcons(),
  openGraph: laxOpenGraph("shop", {
    title: LAX_PRODUCT_NAMES.shop,
    description: "London Art Exchange — collect contemporary art editions.",
    url: "/",
  }),
  twitter: {
    card: "summary_large_image",
    title: LAX_PRODUCT_NAMES.shop,
    description: "London Art Exchange — collect contemporary art editions.",
  },
});

export const viewport: Viewport = laxViewport();

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [crossProductFooterLinks, viewer, cookieStore] = await Promise.all([
    Promise.resolve(loadShopCrossProductFooterLinks()),
    loadShopViewerState(),
    cookies(),
  ]);
  const silentFedcmProps = resolveShopSilentFedcmBootstrapProps(
    cookieStore.getAll(),
    viewer.kind === "authenticated",
  );
  const linkablePolicies = loadLinkableShopPolicies();
  const themePreference = parseLaxTheme(cookieStore.get(LAX_THEME_COOKIE)?.value);
  return (
    <html
      lang={LAX_LANG}
      {...laxDensityAttributes("client")}
      className={`${montserrat.variable} ${outfit.variable}${themePreference === "dark" ? " dark" : ""}`}
      suppressHydrationWarning
    >
      <head>
        <MarketingThemeScript />
      </head>
      <body>
        <CatalogueImageProvider viewer="shop" origins={loadShopCatalogueImageOrigins()}>
          <ShopSmoothScroll>
            <a href="#main-content" className="shop-skip-link">
              Skip to content
            </a>
            <MarketingOfflineBanner probePath="/health/live" />
            <div className="overflow-x-clip">
              <ShopHeader />
              <Suspense fallback={null}>
                <ShopSilentFedcmBootstrap fedcm={silentFedcmProps} />
                <SilentSignInNotice
                  logoutActionUrl={shopIdentityUrl("/logout")}
                  displayName={viewer.kind === "authenticated" ? viewer.displayName : null}
                  email={viewer.kind === "authenticated" ? viewer.email : null}
                />
                <ShopTransientNotices
                  merged={
                    <Notice
                      tone="success"
                      title="Your guest basket was merged into your signed-in account."
                      actions={<ShopTransientNoticeClose />}
                      className="shop-transient-notice"
                    />
                  }
                  failed={
                    <Notice
                      tone="danger"
                      alert
                      title="We could not merge your guest basket after sign-in. Your items may still be on this device."
                      actions={<ShopTransientNoticeClose />}
                      className="shop-transient-notice"
                    />
                  }
                />
              </Suspense>
              {children}
            </div>
            <ShopFooter
              crossProductLinks={crossProductFooterLinks}
              accountState={toShopFooterAccountState(viewer)}
              linkablePolicies={linkablePolicies}
            />
            <MarketingBottomBarSpace />
            <EssentialCookiesDialog
              productName={LAX_PRODUCT_NAMES.shop}
              cookieDocument={
                linkablePolicies.includes("cookies")
                  ? { href: SHOP_POLICY_PATHS.cookies, product: "shop" }
                  : undefined
              }
              Link={Link}
            />
          </ShopSmoothScroll>
        </CatalogueImageProvider>
      </body>
    </html>
  );
}
