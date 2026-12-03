import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function loadFresh() {
  vi.resetModules();
  return import("./security-headers");
}

describe("applyPageSecurityHeaders", () => {
  beforeEach(() => {
    vi.stubEnv("CSP_ENFORCE", "0");
    vi.stubEnv("NODE_ENV", "test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sets the CSP with the given nonce and the framing, sniffing and referrer headers", async () => {
    const { applyPageSecurityHeaders } = await loadFresh();
    const headers = new Headers();

    await applyPageSecurityHeaders(headers, "test-nonce");

    const csp = headers.get("content-security-policy-report-only") ?? "";
    expect(csp).toContain("'nonce-test-nonce'");
    expect(csp).toMatch(/'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("generates a fresh nonce when none is given", async () => {
    const { applyPageSecurityHeaders } = await loadFresh();
    const first = new Headers();
    const second = new Headers();

    await applyPageSecurityHeaders(first);
    await applyPageSecurityHeaders(second);

    const nonceOf = (headers: Headers) =>
      headers.get("content-security-policy-report-only")?.match(/'nonce-([^']+)'/)?.[1];
    expect(nonceOf(first)).toBeTruthy();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
  });

  it("enforces the CSP when CSP_ENFORCE is set", async () => {
    vi.stubEnv("CSP_ENFORCE", "1");
    const { applyPageSecurityHeaders } = await loadFresh();
    const headers = new Headers();

    await applyPageSecurityHeaders(headers);

    expect(headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(headers.has("content-security-policy-report-only")).toBe(false);
  });

  it("sends HSTS only in production", async () => {
    const { applyPageSecurityHeaders } = await loadFresh();
    const devHeaders = new Headers();
    await applyPageSecurityHeaders(devHeaders);
    expect(devHeaders.has("strict-transport-security")).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    const prodHeaders = new Headers();
    await applyPageSecurityHeaders(prodHeaders);
    expect(prodHeaders.get("strict-transport-security")).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
  });
});

describe("applyApiSecurityHeaders", () => {
  beforeEach(() => {
    vi.stubEnv("CSP_ENFORCE", "0");
    vi.stubEnv("NODE_ENV", "test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows same-origin framing only, with no scripts or subresources", async () => {
    const { applyApiSecurityHeaders } = await loadFresh();
    const headers = new Headers({ "content-type": "application/json" });

    applyApiSecurityHeaders(headers);

    expect(headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'self'; sandbox",
    );
    expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("enforces the policy even while the page CSP is report-only", async () => {
    const { applyApiSecurityHeaders } = await loadFresh();
    const headers = new Headers({
      "content-security-policy-report-only": "default-src *",
    });

    applyApiSecurityHeaders(headers);

    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
    expect(headers.has("content-security-policy-report-only")).toBe(false);
  });

  it.each(["application/pdf", "Application/PDF; charset=binary"])(
    "only limits framing of a %s document, so every browser's viewer can render it",
    async (type) => {
      const { applyApiSecurityHeaders } = await loadFresh();
      const headers = new Headers({ "content-type": type });

      applyApiSecurityHeaders(headers);

      expect(headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
      expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
      expect(headers.get("x-content-type-options")).toBe("nosniff");
    },
  );

  it("sends the same referrer policy and HSTS as pages", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { applyApiSecurityHeaders, applyPageSecurityHeaders } = await loadFresh();
    const api = new Headers();
    const page = new Headers();

    applyApiSecurityHeaders(api);
    await applyPageSecurityHeaders(page, "n");

    for (const name of ["referrer-policy", "strict-transport-security", "x-content-type-options"]) {
      expect(api.get(name)).toBeTruthy();
      expect(api.get(name)).toBe(page.get(name));
    }
  });

  it("leaves the page policy unchanged", async () => {
    const { applyApiSecurityHeaders, applyPageSecurityHeaders } = await loadFresh();
    const before = new Headers();
    await applyPageSecurityHeaders(before, "n");

    applyApiSecurityHeaders(new Headers());
    const after = new Headers();
    await applyPageSecurityHeaders(after, "n");

    expect([...after]).toEqual([...before]);
    expect(after.get("x-frame-options")).toBe("DENY");
    expect(after.get("content-security-policy-report-only")).toContain("frame-ancestors 'none'");
  });
});
