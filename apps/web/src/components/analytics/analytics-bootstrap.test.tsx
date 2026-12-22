import { gtmAllowed } from "@/lib/analytics/consent/categories";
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
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const states = [
    { name: "no choice yet or rejected", analytics: false, marketing: false, loads: false },
    { name: "analytics only", analytics: true, marketing: false, loads: true },
    { name: "marketing only", analytics: false, marketing: true, loads: true },
    { name: "both", analytics: true, marketing: true, loads: true },
  ];

  for (const state of states) {
    it(`${state.loads ? "renders" : "does not render"} the GTM script: ${state.name}`, () => {
      const scripts = gtmScripts(<AnalyticsBootstrap nonce="n" gtmAllowed={gtmAllowed(state)} />);
      expect(scripts).toHaveLength(state.loads ? 1 : 0);
      if (state.loads) expect(scripts[0]?.getAttribute("src")).toContain("gtm.js?id=GTM-TEST123");
    });
  }

  it("renders nothing where analytics is not enabled, even after Accept", () => {
    consent.enabled = false;
    expect(gtmScripts(<AnalyticsBootstrap nonce="n" gtmAllowed />)).toHaveLength(0);
  });
});
