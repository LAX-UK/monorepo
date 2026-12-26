import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

describe("security response headers", () => {
  it("sends the shared set on every route and no Content-Security-Policy", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const all = rules.find((rule) => rule.source === "/:path*");
    const keys = all?.headers.map((header) => header.key) ?? [];
    expect(keys).toEqual(
      expect.arrayContaining([
        "X-Content-Type-Options",
        "Referrer-Policy",
        "X-Frame-Options",
        "Permissions-Policy",
      ]),
    );
    expect(all?.headers.find((header) => header.key === "X-Frame-Options")?.value).toBe("DENY");
    expect(keys).not.toContain("Content-Security-Policy");
  });
});
