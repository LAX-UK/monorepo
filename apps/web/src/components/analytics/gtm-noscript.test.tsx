import { gtmAllowed } from "@/lib/analytics/consent/categories";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GtmNoscript } from "./gtm-noscript";

vi.mock("@/lib/analytics/is-enabled", () => ({ isAnalyticsEnabled: () => true }));

const states = [
  { name: "none", analytics: false, marketing: false, loads: false },
  { name: "analytics only", analytics: true, marketing: false, loads: true },
  { name: "marketing only", analytics: false, marketing: true, loads: true },
  { name: "both", analytics: true, marketing: true, loads: true },
];

describe("GtmNoscript", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_GTM_ID", "GTM-TEST123");
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  for (const state of states) {
    it(`${state.loads ? "renders" : "does not render"} the iframe: ${state.name}`, () => {
      const { container } = render(<GtmNoscript gtmAllowed={gtmAllowed(state)} />);
      expect(container.querySelectorAll("noscript").length).toBe(state.loads ? 1 : 0);
    });
  }
});
