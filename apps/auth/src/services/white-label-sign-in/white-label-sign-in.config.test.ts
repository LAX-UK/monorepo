import { describe, expect, it } from "vitest";
import { auctionsOriginFromEnv } from "./white-label-sign-in.config.js";

describe("auctionsOriginFromEnv", () => {
  it("is the first return host while sign-in is on", () => {
    expect(
      auctionsOriginFromEnv({
        ATG_SSO_ENABLED: true,
        ATG_SSO_RETURN_HOSTS: ["Auctions.LAX.bid", "other.example"],
      }),
    ).toBe("https://auctions.lax.bid");
  });

  it("is absent when sign-in is off or no host is set", () => {
    expect(
      auctionsOriginFromEnv({ ATG_SSO_ENABLED: false, ATG_SSO_RETURN_HOSTS: ["auctions.lax.bid"] }),
    ).toBeUndefined();
    expect(
      auctionsOriginFromEnv({ ATG_SSO_ENABLED: true, ATG_SSO_RETURN_HOSTS: [] }),
    ).toBeUndefined();
  });
});
