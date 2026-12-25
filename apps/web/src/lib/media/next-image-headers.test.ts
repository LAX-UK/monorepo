import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("next.config headers for /_next/image", () => {
  it("asks Cloudflare-based shared caches not to store resized pictures", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const rule = rules.find((entry) => entry.source === "/_next/image");
    expect(rule?.headers).toEqual([{ key: "CDN-Cache-Control", value: "no-store" }]);
  });

  it("leaves Cache-Control and Vary to Next", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const keys = rules
      .filter((entry) => entry.source === "/_next/image")
      .flatMap((entry) => entry.headers.map((header) => header.key.toLowerCase()));
    expect(keys).not.toContain("cache-control");
    expect(keys).not.toContain("vary");
  });
});
