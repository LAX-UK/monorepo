import path from "node:path";
import { fileURLToPath } from "node:url";
import { baseSecurityHeaders } from "@auction/http-headers/security-headers";
import { resolveSentryOrg } from "@auction/observability";
import { keepNextLinkPassable } from "@auction/observability/next-link";
import { optimizedPackageImports } from "@auction/observability/next-package-imports";
import { addSizeBuildDeterminism } from "@auction/observability/next-size-build";
import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";

const workspaceRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
// Image hosts are fixed at build time; shop-api serves uploaded media from the lax-media CDN.
const MEDIA_CDN_HOST = "lax-media.lon1.cdn.digitaloceanspaces.com";
const imageRemoteHosts = [
  ...new Set([
    MEDIA_CDN_HOST,
    ...(process.env.SHOP_IMAGE_REMOTE_HOSTS ?? "")
      .split(",")
      .map((host) => host.trim())
      .filter(Boolean),
  ]),
];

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
  transpilePackages: ["@auction/ui", "@auction/marketing-ui", "@auction/shop-portal"],
  experimental: {
    optimizePackageImports: optimizedPackageImports("shop"),
  },
  webpack(config, { isServer, dev }) {
    // CI size-measurement builds only: settles webpack ties in a fixed order (see the plugin).
    addSizeBuildDeterminism(config, { isServer, dev });
    keepNextLinkPassable(config, { isServer });
    if (!isServer && !dev) addEmptyStateChunk(config);
    return config;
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
    return [
      { source: "/contact", destination: "/help#contact", permanent: false },
      { source: "/shipping", destination: "/delivery", permanent: false },
    ];
  },
  images: {
    // Uploads get a fresh UUID key and seed assets never change, so a cached optimisation stays valid.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: imageRemoteHosts.map((hostname) => ({
      protocol: "https" as const,
      hostname,
    })),
  },
};

/**
 * The shared kit empty state, its drawings and the status actions. The root layout already loads
 * them (marketing-ui's alert-link page renders the kit state) and every route `error.tsx`
 * renders them too, through the kit's route error state. Each boundary is its own entry, and below webpack's 20 KB split threshold the
 * modules were copied into the layout chunk and again into each boundary's chunk. One forced chunk
 * ships them once (the same fix as Bid's `shell-routes` chunk in apps/web/next.config.ts).
 * Shop's own boundary pieces (the error state and the status actions) go with them, and so do the
 * kit button, its classes and its tooltip, which the kit's route error state renders.
 */
const EMPTY_STATE_MODULES = [
  /[\\/]packages[\\/]ui[\\/](?:dist|src)[\\/]lax[\\/](?:empty-state|route-error-state|button-link|button|button-variants|tooltip)\.(?:js|tsx?)$/,
  /[\\/]packages[\\/]ui[\\/](?:dist|src)[\\/](?:lax[\\/]error-copy|lib[\\/]use-report-once)\.(?:js|ts)$/,
  /[\\/]packages[\\/]ui[\\/](?:dist|src)[\\/]components[\\/]ui[\\/]lax-illustration\.(?:js|tsx?)$/,
  /[\\/]packages[\\/]marketing-ui[\\/](?:dist|src)[\\/]marketing-status-state\.(?:js|tsx)$/,
  // What they import that every page already loads with its frame: `cn` and the focus ring.
  /[\\/]packages[\\/]ui[\\/](?:dist|src)[\\/]lib[\\/]utils\.(?:js|ts)$/,
  /[\\/]packages[\\/]branding[\\/](?:dist|src)[\\/]marketing-chrome\.(?:js|ts)$/,
  /[\\/]packages[\\/]ui[\\/](?:dist|src)[\\/]components[\\/]ui[\\/](?:tooltip|hatch-pattern|button-disabled-reason)\.(?:js|tsx)$/,
  /[\\/]packages[\\/]ui[\\/](?:dist|src)[\\/]lax[\\/](?:density|styles)\.(?:js|tsx?)$/,
  /[\\/]packages[\\/]branding[\\/](?:dist|src)[\\/]product-names\.(?:js|ts)$/,
  // The icon base the kit button's spinner draws on (not the icons: each stays with its page).
  /[\\/]lucide-react[\\/]dist[\\/]esm[\\/](?:Icon|createLucideIcon|defaultAttributes|shared[\\/]src[\\/]utils)\.js$/,
  /[\\/]apps[\\/]shop[\\/]src[\\/]components[\\/](?:shop-route-error-state|shop-status-state-actions)\.tsx$/,
];

function addEmptyStateChunk(config: { optimization?: { splitChunks?: unknown } }) {
  const splitChunks = config.optimization?.splitChunks;
  if (!splitChunks || typeof splitChunks !== "object") return;
  const groups = (splitChunks as { cacheGroups?: Record<string, unknown> }).cacheGroups;
  if (!groups) return;
  groups.laxEmptyState = {
    test: (module: { nameForCondition?: () => string | null }) =>
      EMPTY_STATE_MODULES.some((pattern) => pattern.test(module.nameForCondition?.() ?? "")),
    name: "lax-empty-state",
    chunks: "all",
    priority: 20,
    enforce: true,
  };
}

const hasSentry = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN_SHOP);

const sentryBuildOptions = {
  org: resolveSentryOrg(),
  project: process.env.SENTRY_PROJECT ?? "lax-dev-shop",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/sentry-tunnel",
  disableLogger: true,
  automaticVercelMonitors: false,
  // CI size-measurement builds (ROUTE_JS_SIZE_BUILD=1, see docs/engineering/route-js-budgets.md)
  // get one fixed release name instead of the commit SHA, so the release string inlined in the
  // client bundle is the same for a PR and its base. Deploy builds never set the flag.
  ...(process.env.ROUTE_JS_SIZE_BUILD === "1" ? { release: { name: "route-js-size-build" } } : {}),
  ...(process.env.SENTRY_AUTH_TOKEN ? { authToken: process.env.SENTRY_AUTH_TOKEN } : {}),
};

export default hasSentry ? withSentryConfig(nextConfig, sentryBuildOptions) : nextConfig;
