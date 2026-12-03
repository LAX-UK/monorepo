import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function loadFresh() {
  vi.resetModules();
  return import("./security-headers");
}

describe("applySecurityHeaders", () => {
  beforeEach(() => {
    vi.stubEnv("CSP_ENFORCE", "0");
    vi.stubEnv("NODE_ENV", "test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sets the CSP with the given nonce and the framing, sniffing and referrer headers", async () => {
    const { applySecurityHeaders } = await loadFresh();
    const headers = new Headers();

    await applySecurityHeaders(headers, "test-nonce");

    const csp = headers.get("content-security-policy-report-only") ?? "";
    expect(csp).toContain("'nonce-test-nonce'");
    expect(csp).toMatch(/'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("generates a fresh nonce when none is given", async () => {
    const { applySecurityHeaders } = await loadFresh();
    const first = new Headers();
    const second = new Headers();

    await applySecurityHeaders(first);
    await applySecurityHeaders(second);

    const nonceOf = (headers: Headers) =>
      headers.get("content-security-policy-report-only")?.match(/'nonce-([^']+)'/)?.[1];
    expect(nonceOf(first)).toBeTruthy();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
  });

  it("enforces the CSP when CSP_ENFORCE is set", async () => {
    vi.stubEnv("CSP_ENFORCE", "1");
    const { applySecurityHeaders } = await loadFresh();
    const headers = new Headers();

    await applySecurityHeaders(headers);

    expect(headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(headers.has("content-security-policy-report-only")).toBe(false);
  });

  it("sends HSTS only in production", async () => {
    const { applySecurityHeaders } = await loadFresh();
    const devHeaders = new Headers();
    await applySecurityHeaders(devHeaders);
    expect(devHeaders.has("strict-transport-security")).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    const prodHeaders = new Headers();
    await applySecurityHeaders(prodHeaders);
    expect(prodHeaders.get("strict-transport-security")).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
  });
});
