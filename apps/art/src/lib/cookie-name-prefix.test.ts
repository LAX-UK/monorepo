import { afterEach, describe, expect, it, vi } from "vitest";

async function names() {
  vi.resetModules();
  const identity = await import("./art-identity.server");
  const consent = await import("./analytics/art-consent");
  return [
    identity.ART_IDENTITY_SESSION_COOKIE,
    identity.ART_IDENTITY_ID_TOKEN_COOKIE,
    consent.ART_CONSENT_COOKIE,
    consent.artConsentCookie("granted", true).split("=")[0],
  ];
}

afterEach(() => vi.unstubAllEnvs());

describe("lax.art cookie names", () => {
  it("are unchanged when no prefix is set", async () => {
    expect(await names()).toEqual([
      "shop_identity_session",
      "shop_identity_id_token",
      "lax_art_consent",
      "lax_art_consent",
    ]);
  });

  it("carry the prefix when one is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    expect(await names()).toEqual([
      "lax-test-shop_identity_session",
      "lax-test-shop_identity_id_token",
      "lax-test-lax_art_consent",
      "lax-test-lax_art_consent",
    ]);
  });
});
