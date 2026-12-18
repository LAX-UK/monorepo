import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Every first-party cookie the Bid site sets or reads, by its name with no environment cookie
 * name prefix (what live uses) and with `lax-test-`.
 */
async function names(): Promise<Record<string, string>> {
  vi.resetModules();
  const [
    theme,
    consent,
    attribution,
    acting,
    notice,
    flash,
    widgets,
    density,
    restore,
    invite,
    onboarding,
    silent,
    session,
    bffView,
  ] = await Promise.all([
    import("@/lib/preferences/theme-cookie"),
    import("@/lib/analytics/consent/cookie"),
    import("@/lib/analytics/marketing-attribution-cookie"),
    import("@/lib/legal-entity/client-acting-context"),
    import("@/lib/navigation/account-notice"),
    import("@/lib/admin/flash/flash-cookie"),
    import("@/lib/admin/dashboard-widgets.vm"),
    import("@/lib/preferences/dashboard-density-cookie"),
    import("@/lib/legal-entity/restore-loop"),
    import("@/lib/legal-entity/pending-invite-cookie.server"),
    import("@/lib/bff/onboarding-invite-cookie.server"),
    import("@/lib/auth/silent-sign-in/config"),
    import("@/lib/bff/session-cookie.constants"),
    import("@/lib/bff/view-session-cookie"),
  ]);
  const { ADMIN_FLASH } = await import("@/lib/admin/flash/admin-flash");
  const { CLIENT_FLASH } = await import("@/lib/flash/client-flash");
  const { viewCookieName } = await import("@/lib/preferences/view-cookie");
  const { VIEWER_ZONE_COOKIE } = await import("@auction/datetime");
  const { cookieName } = await import("@auction/identity-contracts/cookie-names");
  const { VIEWER_ZONE_INIT_SNIPPET } = await import("@/lib/csp/viewer-zone-init-snippet");
  const { STAFF_NAV_COOKIE, STAFF_THEME_COOKIE } = await import("@auction/staff-ui");
  return {
    theme: theme.THEME_COOKIE_NAME,
    consent: consent.CONSENT_COOKIE_NAME,
    attribution: attribution.LAX_ATTRIBUTION_COOKIE,
    acting: acting.ACTING_LEGAL_ENTITY_COOKIE,
    accountNotice: notice.ACCOUNT_NOTICE_COOKIE,
    adminFlash: flash.ADMIN_FLASH_COOKIE,
    adminFlashAudience: ADMIN_FLASH.cookie,
    clientFlash: CLIENT_FLASH.cookie,
    widgets: widgets.ADMIN_DASHBOARD_WIDGETS_COOKIE,
    density: density.DASHBOARD_DENSITY_COOKIE,
    restore: restore.RESTORE_MARKER_COOKIE,
    pendingInvite: invite.PENDING_ENTITY_INVITE_COOKIE,
    onboardingInvite: onboarding.BID_ONBOARDING_INVITE_COOKIE,
    silentNotice: silent.BID_SILENT_NOTICE_COOKIE,
    session: session.getBidSessionCookieName({ NODE_ENV: "production" } as NodeJS.ProcessEnv),
    sessionLocal: session.getBidSessionCookieName({ NODE_ENV: "development" } as NodeJS.ProcessEnv),
    view: viewCookieName("lots"),
    zone: cookieName(VIEWER_ZONE_COOKIE),
    zoneScript: VIEWER_ZONE_INIT_SNIPPET.includes(
      `N=${JSON.stringify(cookieName(VIEWER_ZONE_COOKIE))}`,
    )
      ? cookieName(VIEWER_ZONE_COOKIE)
      : "script uses another name",
    staffNav: STAFF_NAV_COOKIE,
    staffTheme: STAFF_THEME_COOKIE,
    // What the API is sent: the canonical name, whatever the browser holds.
    forwardedToApi: bffView.viewSessionCookieFromValue(
      "eyJ2IjoxLCJlIjoiMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAxIiwiaSI6eyJzaWQiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDIifX0",
    ) as string,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("web cookie names", () => {
  it("are exactly what live uses when no prefix is set", async () => {
    expect(await names()).toEqual({
      theme: "lax_theme",
      consent: "lax_consent",
      attribution: "_lax_attr",
      acting: "lax_acting_legal_entity_id",
      accountNotice: "lax_account_notice",
      adminFlash: "lax-admin-flash",
      adminFlashAudience: "lax-admin-flash",
      clientFlash: "lax-client-flash",
      widgets: "lax_admin_dashboard_widgets",
      density: "lax_dashboard_density",
      restore: "lax_account_restored",
      pendingInvite: "pending_entity_invite",
      onboardingInvite: "bid_onboarding_invite",
      silentNotice: "bid_sso_notice",
      session: "__Host-lax-bid-session",
      sessionLocal: "lax-bid-session",
      view: "lax_view_lots",
      zone: "lax_tz",
      zoneScript: "lax_tz",
      staffNav: "lax_staff_nav",
      staffTheme: "lax_staff_theme",
      forwardedToApi: expect.stringMatching(/^lax_acting_legal_entity_id=/),
    });
  }, 30_000);

  it("all carry the prefix when one is set, with __Host- kept first", async () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    const prefixed = await names();
    expect(prefixed.session).toBe("__Host-lax-test-lax-bid-session");
    expect(prefixed.sessionLocal).toBe("lax-test-lax-bid-session");
    for (const [key, name] of Object.entries(prefixed)) {
      if (key === "forwardedToApi" || key === "session") continue;
      expect(name, key).toMatch(/^lax-test-/);
    }
    // The API reads the canonical name; the prefix never crosses to it.
    expect(prefixed.forwardedToApi).toMatch(/^lax_acting_legal_entity_id=/);
  }, 30_000);
});
