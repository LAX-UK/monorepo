import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsBootstrap } from "./analytics-bootstrap";

const consent = vi.hoisted(() => ({ enabled: true }));

vi.mock("next/script", () => ({
  default: (props: { src?: string; id?: string }) => (
    <script data-testid="gtm" id={props.id} src={props.src} />
  ),
}));
vi.mock("@/lib/analytics/is-enabled", () => ({ isAnalyticsEnabled: () => consent.enabled }));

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

  it("renders no GTM script until analytics is allowed (no choice yet, or rejected)", () => {
    expect(gtmScripts(<AnalyticsBootstrap nonce="n" analyticsGranted={false} />)).toHaveLength(0);
  });

  it("renders the GTM script once analytics is accepted", () => {
    const scripts = gtmScripts(<AnalyticsBootstrap nonce="n" analyticsGranted />);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute("src")).toContain("gtm.js?id=GTM-TEST123");
  });

  it("renders nothing where analytics is not enabled, even after Accept", () => {
    consent.enabled = false;
    expect(gtmScripts(<AnalyticsBootstrap nonce="n" analyticsGranted />)).toHaveLength(0);
  });
});
