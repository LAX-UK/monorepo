import { AnalyticsBootstrap } from "@/components/analytics/analytics-bootstrap";
import { AnalyticsDebugPanelLazy } from "@/components/analytics/analytics-debug-panel-lazy";
import { AnalyticsPageView } from "@/components/analytics/analytics-page-view";
import { AuthAnalyticsSync } from "@/components/analytics/auth-analytics-sync";
import { ConsentInit } from "@/components/analytics/consent-init";
import { GtmNoscript } from "@/components/analytics/gtm-noscript";
import { MarketingAttributionSync } from "@/components/analytics/marketing-attribution-sync";
import { MarketingClickIdsSync } from "@/components/analytics/marketing-click-ids-sync";
import { MarketingConsentRecordsSyncLazy } from "@/components/analytics/marketing-consent-records-sync-lazy";
import { SilentSignInNotice } from "@/components/auth/silent-sign-in-notice.client";
import { AccountZonePreference } from "@/components/layout/account-zone-preference";
import { BottomChromeSync } from "@/components/layout/bottom-chrome-sync";
import { ChunkLoadRecoveryInit } from "@/components/layout/chunk-load-recovery-init";
import { SessionThemeSync } from "@/components/layout/session-theme-sync";
import {
  SignedInAccountSwitchGreeting,
  SignedInPushBootstrap,
} from "@/components/layout/signed-in-extras";
import { ThemeInit } from "@/components/layout/theme-init";
import { ThemeSystemListener } from "@/components/layout/theme-system-listener";
import { ViewerZoneInit } from "@/components/layout/viewer-zone-init";
import { WebVitalsReporter } from "@/components/layout/web-vitals-reporter";
import { ConsentShell } from "@/components/marketing/consent/consent-shell";
import { PwaInstallPrompt } from "@/components/pwa/pwa-install-prompt";
import { Toaster } from "@/components/ui/toaster";
import { gtmAllowed } from "@/lib/analytics/consent/categories";
import { ConsentProvider } from "@/lib/analytics/consent/context";
import { readConsentFromCookies } from "@/lib/analytics/consent/server";
import { isAnalyticsEnabled } from "@/lib/analytics/is-enabled";
import { AuthSessionProvider } from "@/lib/auth/auth-session-provider";
import { resolveSilentFedcmBootstrapProps } from "@/lib/auth/fedcm/resolve-silent-fedcm-props.server";
import { SilentFedcmBootstrap } from "@/lib/auth/fedcm/silent-fedcm-bootstrap.client";
import { SilentSignInResultEmitter } from "@/lib/auth/fedcm/silent-sign-in-result.client";
import { hasAuthSessionCookie } from "@/lib/auth/session-cookie";
import { isSessionLookupTransientError } from "@/lib/auth/session-lookup-error";
import { SITE_SHORT_NAME, SITE_THEME_COLOR_DARK, SITE_THEME_COLOR_LIGHT } from "@/lib/brand";
import { BID_CONNECTIVITY_PROBE_PATH } from "@/lib/connection/connectivity-probe-path";
import type { SessionUser } from "@/lib/data/contracts";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { resolveSessionThemeSyncProp } from "@/lib/preferences/resolve-root-theme.server";
import { isSsrDarkClass } from "@/lib/preferences/ssr-theme-dark";
import { resolveEffectiveThemePreference } from "@/lib/preferences/sync-theme-cookie.server";
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_COOKIE_NAME,
  parseThemeCookie,
} from "@/lib/preferences/theme-cookie";
import { AppQueryProvider } from "@/lib/query/query-provider";
import { isIndexingAllowedAtBuildTime } from "@/lib/seo/is-indexing-allowed";
import { rootMetadataBase } from "@/lib/seo/metadata-factory";
import { jsonLdScript, organizationJsonLd, websiteJsonLd } from "@/lib/seo/structured-data";
import { accountTimeZoneFor, loadViewerZone } from "@/lib/time/viewer-zone.server";
import { MarketingOfflineBanner } from "@auction/marketing-ui/connectivity/marketing-offline-banner";
import { cn } from "@auction/ui/lib/utils";
import { ViewerZoneProvider } from "@auction/ui/time";
import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { montserrat, outfit } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  ...rootMetadataBase(),
  icons: {
    icon: [
      { url: "/favicons/favicon.ico" },
      { url: "/favicons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/favicons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: SITE_SHORT_NAME,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: SITE_THEME_COLOR_LIGHT },
    { media: "(prefers-color-scheme: dark)", color: SITE_THEME_COLOR_DARK },
  ],
};

async function loadRootSessionUser(): Promise<SessionUser | null> {
  try {
    return await getServerSessionUser();
  } catch (error) {
    if (isSessionLookupTransientError(error)) return null;
    throw error;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const hdrs = await headers();
  const nonce = hdrs.get("x-nonce") ?? "";
  const rootJsonLd = isIndexingAllowedAtBuildTime()
    ? jsonLdScript(organizationJsonLd(), websiteJsonLd())
    : null;
  const cookieStore = await cookies();
  const cookieHeader = hdrs.get("cookie") ?? "";
  const existingTheme = parseThemeCookie(cookieStore.get(THEME_COOKIE_NAME)?.value);
  const authCookiePresent = hasAuthSessionCookie(cookieHeader);
  const user = authCookiePresent ? await loadRootSessionUser() : null;
  const profileTheme = user?.uiPreferences?.theme ?? DEFAULT_THEME_PREFERENCE;
  const themePref =
    existingTheme ?? (await resolveEffectiveThemePreference(user ? profileTheme : undefined));
  const hasSession = Boolean(user) || authCookiePresent;
  const silentFedcmProps = resolveSilentFedcmBootstrapProps(cookieStore, hasSession);
  const consentSnapshot = readConsentFromCookies(cookieStore);
  const viewerZone = await loadViewerZone(cookieStore, accountTimeZoneFor(user?.timeZone));
  const isDark = isSsrDarkClass(themePref, hdrs.get("sec-ch-prefers-color-scheme"));

  return (
    <html
      lang="en"
      className={cn(montserrat.variable, outfit.variable, isDark && "dark")}
      suppressHydrationWarning
    >
      <head>
        <ThemeInit />
        <ViewerZoneInit />
        <ChunkLoadRecoveryInit />
        {isAnalyticsEnabled() ? <ConsentInit snapshot={consentSnapshot} nonce={nonce} /> : null}
      </head>
      <body>
        <ConsentProvider initialSnapshot={consentSnapshot}>
          <GtmNoscript gtmAllowed={gtmAllowed(consentSnapshot)} />
          <BottomChromeSync />
          <SessionThemeSync
            theme={resolveSessionThemeSyncProp({
              user,
              existingTheme,
              defaultTheme: DEFAULT_THEME_PREFERENCE,
            })}
          />
          <ThemeSystemListener />
          {rootJsonLd ? (
            <script
              type="application/ld+json"
              suppressHydrationWarning
              {...(nonce ? { nonce } : {})}
            >
              {rootJsonLd}
            </script>
          ) : null}
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          <AnalyticsBootstrap nonce={nonce} gtmAllowed={gtmAllowed(consentSnapshot)} />
          <Suspense fallback={null}>
            <AnalyticsPageView />
            <AuthAnalyticsSync />
          </Suspense>
          <MarketingClickIdsSync />
          <MarketingAttributionSync />
          {user ? <MarketingConsentRecordsSyncLazy userId={user.id} /> : null}
          <MarketingOfflineBanner probePath={BID_CONNECTIVITY_PROBE_PATH} />
          <AuthSessionProvider serverUser={user} authCookiePresent={authCookiePresent}>
            <Suspense fallback={null}>
              <SilentSignInResultEmitter />
              <SilentSignInNotice />
              <SilentFedcmBootstrap fedcm={silentFedcmProps} />
            </Suspense>
            <AppQueryProvider>
              <SignedInPushBootstrap />
              <PwaInstallPrompt />
              <ViewerZoneProvider initial={viewerZone}>
                <AccountZonePreference timeZone={user?.timeZone ?? null}>
                  {children}
                </AccountZonePreference>
              </ViewerZoneProvider>
              <SignedInAccountSwitchGreeting />
            </AppQueryProvider>
          </AuthSessionProvider>
          <Toaster />
          <WebVitalsReporter />
          <ConsentShell />
          <AnalyticsDebugPanelLazy />
        </ConsentProvider>
      </body>
    </html>
  );
}
