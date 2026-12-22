import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackPageView, trackSearch, trackSignUp } from "./events";

const consent = vi.hoisted(() => ({
  current: null as { analytics: boolean; marketing: boolean } | null,
}));

vi.mock("./is-enabled", () => ({ isAnalyticsEnabled: () => true }));
vi.mock("./consent-headers", () => ({ readConsentFromDocument: () => consent.current }));

const STATES = [
  { name: "none", analytics: false, marketing: false },
  { name: "analytics only", analytics: true, marketing: false },
  { name: "marketing only", analytics: false, marketing: true },
  { name: "both", analytics: true, marketing: true },
] as const;

describe("event pushes by consent state", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    window.dataLayer = [];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    window.dataLayer = [];
    consent.current = null;
  });

  it("pushes nothing before a choice", () => {
    consent.current = null;
    expect(trackSignUp()).toBeNull();
    expect(trackPageView("/")).toBeNull();
    expect(trackSearch("rolex")).toBeNull();
    expect(window.dataLayer).toHaveLength(0);
  });

  for (const state of STATES) {
    const either = state.analytics || state.marketing;
    describe(state.name, () => {
      beforeEach(() => {
        consent.current = { analytics: state.analytics, marketing: state.marketing };
      });

      it(`${state.marketing ? "pushes" : "does not push"} conversion events`, () => {
        expect(trackSignUp() !== null).toBe(state.marketing);
      });

      it(`${either ? "pushes" : "does not push"} the page view`, () => {
        expect(trackPageView("/lots") !== null).toBe(either);
      });

      it(`${state.analytics ? "pushes" : "does not push"} GA4-only events`, () => {
        expect(trackSearch("rolex") !== null).toBe(state.analytics);
      });
    });
  }
});
