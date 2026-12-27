import {
  LAX_LANG,
  laxFaviconMetadataIcons,
  laxViewport,
  productTitleTemplate,
} from "@auction/branding";
import { BOTTOM_BAR_TOAST_MOBILE_OFFSET } from "@auction/marketing-ui/bottom-bar/bottom-toast-offset";
import { MarketingOfflineBanner } from "@auction/marketing-ui/connectivity/marketing-offline-banner";
import { LaxDensityProvider, Toaster, laxDensityAttributes } from "@auction/ui/lax";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ACCOUNT_THEME_INIT_SNIPPET } from "../lib/theme";
import { montserrat, outfit } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: productTitleTemplate("account"),
  description: "Manage your lax account: your details, password and two-step verification.",
  icons: laxFaviconMetadataIcons(),
  robots: { index: false, follow: false },
};

export const viewport: Viewport = laxViewport();

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The theme script sets the `dark` class before React hydrates, so the attribute differs.
    <html
      lang={LAX_LANG}
      data-lax-product="account"
      {...laxDensityAttributes("client")}
      className={`${montserrat.variable} ${outfit.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted static theme bootstrap, no user input
          dangerouslySetInnerHTML={{ __html: ACCOUNT_THEME_INIT_SNIPPET }}
        />
      </head>
      <body className="min-h-screen bg-page-bg font-body text-on-surface antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <MarketingOfflineBanner probePath="/health/live" />
        <LaxDensityProvider density="client">{children}</LaxDensityProvider>
        <Toaster density="client" mobileOffset={BOTTOM_BAR_TOAST_MOBILE_OFFSET} />
      </body>
    </html>
  );
}
