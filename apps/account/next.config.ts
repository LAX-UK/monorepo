import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSentryOrg } from "@auction/observability";
import { keepNextLinkPassable } from "@auction/observability/next-link";
import { optimizedPackageImports } from "@auction/observability/next-package-imports";
import { addSizeBuildDeterminism } from "@auction/observability/next-size-build";
import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";
import { parseMediaOrigins } from "./src/lib/media-origins";
import { STRIPE_CONNECT_PATH, securityHeaders } from "./src/lib/security-headers";

const workspaceRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

const nextConfig: NextConfig = {
  // Always defined at build (empty when no prefix is set), so the bundler folds `cookieName()` to
  // the plain cookie name and browser bundles carry nothing for it.
  env: {
    NEXT_PUBLIC_COOKIE_NAME_PREFIX: process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "",
  },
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
  transpilePackages: ["@auction/ui", "@auction/marketing-ui"],
  // The shared UI barrels export many components and icons; the shared list (see
  // `@auction/observability/next-package-imports`) keeps a page that imports one of them from
  // pulling the whole barrel into its client bundle.
  experimental: {
    optimizePackageImports: optimizedPackageImports("account"),
  },
  async headers() {
    const base = {
      development: process.env.NODE_ENV === "development",
      // Evaluated at build time for the standalone output, so the media variables must be set then.
      imageOrigins: parseMediaOrigins(),
    };
    return [
      { source: "/:path*", headers: securityHeaders(base) },
      // Listed last so its policy replaces the one above on this page alone.
      {
        source: STRIPE_CONNECT_PATH,
        headers: securityHeaders({ ...base, stripeConnect: true }),
      },
    ];
  },
};

const hasSentry = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN_ACCOUNT);

const sentryBuildOptions = {
  org: resolveSentryOrg(),
  project: process.env.SENTRY_PROJECT ?? "lax-dev-account",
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
