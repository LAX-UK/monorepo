import path from "node:path";
import { fileURLToPath } from "node:url";
import { baseSecurityHeaders } from "@auction/http-headers/security-headers";
import { resolveSentryOrg } from "@auction/observability";
import { keepNextLinkPassable } from "@auction/observability/next-link";
import { optimizedPackageImports } from "@auction/observability/next-package-imports";
import { addSizeBuildDeterminism } from "@auction/observability/next-size-build";
import { staffKitPageExtensions } from "@auction/observability/next-staff-kit";
import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";

const workspaceRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

const nextConfig: NextConfig = {
  // Always defined at build (empty when no prefix is set), so the bundler folds `cookieName()` to
  // the plain cookie name and browser bundles carry nothing for it.
  env: {
    NEXT_PUBLIC_COOKIE_NAME_PREFIX: process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "",
  },
  // The staff kit pages (`kit/page.kit.tsx`) are routes only in dev and in builds with
  // LAX_STAFF_KIT_PAGES=1 (the test image); deploy and size builds have none.
  pageExtensions: staffKitPageExtensions(),
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  reactStrictMode: true,
  webpack(config, { isServer, dev }) {
    // CI size-measurement builds only: settles webpack ties in a fixed order (see the plugin).
    addSizeBuildDeterminism(config, { isServer, dev });
    keepNextLinkPassable(config, { isServer });
    return config;
  },
  transpilePackages: ["@auction/ui", "@auction/staff-ui"],
  experimental: {
    optimizePackageImports: optimizedPackageImports("shop-admin"),
  },
  async headers() {
    // The shared non-CSP set; the Content-Security-Policy is decided separately.
    return [
      {
        source: "/:path*",
        headers: baseSecurityHeaders({ development: process.env.NODE_ENV === "development" }),
      },
    ];
  },
  async redirects() {
    // The inbox replaced the read-only list; keep bookmarks and emailed links working.
    return [{ source: "/general-enquiries", destination: "/enquiries", permanent: true }];
  },
};

const hasSentry = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN_ADMIN);

const sentryBuildOptions = {
  org: resolveSentryOrg(),
  project: process.env.SENTRY_PROJECT ?? "lax-dev-admin",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/sentry-tunnel",
  automaticVercelMonitors: false,
  // Strip the SDK's debug logging from every bundle; it only prints with `debug: true`.
  webpack: { treeshake: { removeDebugLogging: true } },
  // CI size-measurement builds (ROUTE_JS_SIZE_BUILD=1, see docs/engineering/route-js-budgets.md)
  // get one fixed release name instead of the commit SHA, so the release string inlined in the
  // client bundle is the same for a PR and its base. Deploy builds never set the flag.
  ...(process.env.ROUTE_JS_SIZE_BUILD === "1" ? { release: { name: "route-js-size-build" } } : {}),
  ...(process.env.SENTRY_AUTH_TOKEN ? { authToken: process.env.SENTRY_AUTH_TOKEN } : {}),
};

export default hasSentry ? withSentryConfig(nextConfig, sentryBuildOptions) : nextConfig;
