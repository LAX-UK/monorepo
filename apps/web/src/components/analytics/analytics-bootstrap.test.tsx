import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsBootstrap } from "./analytics-bootstrap";

const consent = vi.hoisted(() => ({ snapshot: null as unknown, enabled: true }));

vi.mock("@/lib/analytics/consent/context", () => ({
  useConsent: () => ({ snapshot: consent.snapshot }),
}));
vi.mock("next/script", () => ({
  default: (props: { src?: string; id?: string }) => (
    <script data-testid="gtm" id={props.id} src={props.src} />
  ),
}));
vi.mock("@/lib/analytics/is-enabled", () => ({ isAnalyticsEnabled: () => consent.enabled }));

const snap = (analytics: boolean) => ({
  v: 1,
  ts: "2026-11-13T12:00:00.000Z",
  necessary: true,
  analytics,
  marketing: false,
});

function gtmScripts(ui: ReactNode) {
  const { container } = render(ui);
  return container.querySelectorAll('script[src*="googletagmanager.com"]');
}

describe("AnalyticsBootstrap", () => {
  beforeEach(() => {
    consent.enabled = true;
    vi.stubEnv("NEXT_PUBLIC_GTM_ID", "GTM-TEST123");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders no GTM script before the visitor has chosen", () => {
    consent.snapshot = null;
    expect(gtmScripts(<AnalyticsBootstrap nonce="n" />)).toHaveLength(0);
  });

  it("renders no GTM script when analytics is rejected", () => {
    consent.snapshot = snap(false);
    expect(gtmScripts(<AnalyticsBootstrap nonce="n" />)).toHaveLength(0);
  });

  it("renders the GTM script once analytics is accepted", () => {
    consent.snapshot = snap(true);
    const scripts = gtmScripts(<AnalyticsBootstrap nonce="n" />);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute("src")).toContain("gtm.js?id=GTM-TEST123");
  });

  it("renders nothing where analytics is not enabled, even after Accept", () => {
    consent.enabled = false;
    consent.snapshot = snap(true);
    expect(gtmScripts(<AnalyticsBootstrap nonce="n" />)).toHaveLength(0);
  });
});
