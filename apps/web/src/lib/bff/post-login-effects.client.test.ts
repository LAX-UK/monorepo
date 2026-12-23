import { beforeEach, describe, expect, it, vi } from "vitest";

const postAuthBroadcast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/auth-broadcast", () => ({ postAuthBroadcast }));
const expireSharedActingCookie = vi.hoisted(() => vi.fn());
vi.mock("@/lib/legal-entity/client-acting-context", () => ({ expireSharedActingCookie }));
const trackLogin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/events", () => ({ trackLogin }));
vi.mock("@/lib/analytics/sell-funnel", () => ({ trackSellAuthHandoff: vi.fn() }));

import { runHostedPostLoginEffects } from "./post-login-effects.client";

describe("runHostedPostLoginEffects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = "lax_acting_legal_entity_id=11111111-1111-4111-8111-111111111111; path=/";
  });

  it("keeps the account the sign-in callback chose, so the first page needs no restore", () => {
    runHostedPostLoginEffects({
      entryIntent: null,
      analyticsEnabled: false,
      marketingEnabled: false,
      conversionsEnabled: false,
    });
    expect(document.cookie).toContain("lax_acting_legal_entity_id=11111111");
    expect(expireSharedActingCookie).toHaveBeenCalledTimes(1);
    expect(postAuthBroadcast).toHaveBeenCalledWith({ type: "signed-in" });
  });

  it.each([
    [
      "marketing only",
      { analyticsEnabled: false, marketingEnabled: true, conversionsEnabled: true },
      1,
    ],
    [
      "analytics only",
      { analyticsEnabled: true, marketingEnabled: false, conversionsEnabled: false },
      0,
    ],
    ["none", { analyticsEnabled: false, marketingEnabled: false, conversionsEnabled: false }, 0],
  ])("tracks login on the analytics pass: %s", (_name, consent, calls) => {
    runHostedPostLoginEffects({ entryIntent: null, analyticsOnly: true, ...consent });
    expect(trackLogin).toHaveBeenCalledTimes(calls);
  });
});
