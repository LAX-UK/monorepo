import { readFileSync } from "node:fs";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, middleware } from "./middleware";

const runsMiddleware = (url: string) =>
  unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });

describe("LAX Admin middleware matcher", () => {
  it.each([
    "/favicon.ico",
    "/favicons/favicon.ico",
    "/favicons/favicon-16x16.png",
    "/favicons/favicon-32x32.png",
    "/favicons/favicon-96x96.png",
    "/favicons/apple-touch-icon.png",
    "/_next/static/chunks/main.js",
  ])("skips %s so a signed-out browser gets the file, not sign-in", (url) => {
    expect(runsMiddleware(url)).toBe(false);
  });

  it.each(["/", "/orders", "/favicons-report"])("still guards %s", (url) => {
    expect(runsMiddleware(url)).toBe(true);
  });

  it("sends a signed-out page request to sign-in", () => {
    const response = middleware(new NextRequest("https://admin.test/orders"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/api/auth/login");
  });

  it("ships public/ in the image, so skipped favicon paths do not fall through to the staff catch-all", () => {
    // Standalone output leaves public/ out. Without this copy /favicons/* reached
    // (staff)/[...rest], whose layout redirects signed-out visitors to sign-in (307).
    const dockerfile = readFileSync(new URL("../Dockerfile", import.meta.url), "utf8");
    expect(dockerfile).toMatch(
      /COPY --from=builder [^\n]*\/app\/apps\/shop-admin\/public \.\/apps\/shop-admin\/public/,
    );
  });
});
