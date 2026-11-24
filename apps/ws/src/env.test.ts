import { describe, expect, it } from "vitest";
import { envSchema } from "./env.js";

describe("ws env", () => {
  it("defaults the issuer to localhost outside production", () => {
    const r = envSchema.parse({ NODE_ENV: "development" });
    expect(r.OIDC_ISSUER_URL).toBe("http://localhost:3003");
  });

  it("fails production start-up when OIDC_ISSUER_URL is missing", () => {
    expect(envSchema.safeParse({ NODE_ENV: "production" }).success).toBe(false);
  });

  it.each(["http://localhost:3003", "http://127.0.0.1:3003"])(
    "fails production start-up when the issuer is %s",
    (OIDC_ISSUER_URL) => {
      expect(envSchema.safeParse({ NODE_ENV: "production", OIDC_ISSUER_URL }).success).toBe(false);
    },
  );

  it("accepts a real issuer in production", () => {
    const r = envSchema.parse({ NODE_ENV: "production", OIDC_ISSUER_URL: "https://auth.lax.bid" });
    expect(r.OIDC_ISSUER_URL).toBe("https://auth.lax.bid");
  });
});
