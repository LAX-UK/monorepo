import { describe, expect, it } from "vitest";
import { assertClientIpTokenConfigured } from "./client-ip-token-config";

const TOKEN = "t".repeat(32);

describe("assertClientIpTokenConfigured", () => {
  it.each([
    ["unset", undefined],
    ["blank", "   "],
    ["too short", "short-token"],
  ])("refuses to start production with the token %s", (_name, token) => {
    expect(() =>
      assertClientIpTokenConfigured({
        NODE_ENV: "production",
        APP_ENV: "production",
        API_SSR_CLIENT_IP_TOKEN: token,
      }),
    ).toThrow(/API_SSR_CLIENT_IP_TOKEN is required in production/);
  });

  it("treats an unset APP_ENV under NODE_ENV=production as production", () => {
    expect(() => assertClientIpTokenConfigured({ NODE_ENV: "production" })).toThrow();
  });

  it("starts production with a token", () => {
    expect(() =>
      assertClientIpTokenConfigured({
        NODE_ENV: "production",
        APP_ENV: "production",
        API_SSR_CLIENT_IP_TOKEN: TOKEN,
      }),
    ).not.toThrow();
  });

  it.each([
    [{ NODE_ENV: "production", APP_ENV: "test" }],
    [{ NODE_ENV: "development" }],
    [{ NODE_ENV: "test" }],
  ])("does not require it outside production (%o)", (env) => {
    expect(() => assertClientIpTokenConfigured(env)).not.toThrow();
  });
});
