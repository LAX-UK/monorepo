import { describe, expect, it } from "vitest";
import { HSTS_VALUE, baseSecurityHeaders } from "./security-headers";

const value = (headers: ReturnType<typeof baseSecurityHeaders>, key: string) =>
  headers.find((header) => header.key === key)?.value;

describe("baseSecurityHeaders", () => {
  const production = baseSecurityHeaders({ development: false });

  it("sends the shared set in production", () => {
    expect(value(production, "X-Content-Type-Options")).toBe("nosniff");
    expect(value(production, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value(production, "X-Frame-Options")).toBe("DENY");
    expect(value(production, "Strict-Transport-Security")).toBe(HSTS_VALUE);
    expect(HSTS_VALUE).toBe("max-age=63072000; includeSubDomains; preload");
  });

  it("sets no Content-Security-Policy, which each app decides itself", () => {
    expect(value(production, "Content-Security-Policy")).toBeUndefined();
  });

  it("keeps the payment request available for express checkout", () => {
    const policy = value(production, "Permissions-Policy") ?? "";
    expect(policy).toContain("camera=()");
    expect(policy).not.toContain("payment");
  });

  it("skips HSTS in development", () => {
    const dev = baseSecurityHeaders({ development: true });
    expect(value(dev, "Strict-Transport-Security")).toBeUndefined();
    expect(value(dev, "X-Frame-Options")).toBe("DENY");
  });
});
