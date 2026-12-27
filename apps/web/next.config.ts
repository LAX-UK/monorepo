import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSentryOrg } from "@auction/observability";
import { keepNextLinkPassable } from "@auction/observability/next-link";
import { optimizedPackageImports } from "@auction/observability/next-package-imports";
import { addSizeBuildDeterminism } from "@auction/observability/next-size-build";
import { staffKitPageExtensions } from "@auction/observability/next-staff-kit";
import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";
import { lowerSharedChunkSize } from "./src/lib/build/shared-chunk-size";
import { laxAccountOrigin } from "./src/lib/lax-account-url";
import { LAX_MEDIA_DOMAINS, LAX_MEDIA_HOSTS } from "./src/lib/media/bid-image-hosts";
import {
  LEGACY_DASHBOARD_REDIRECTS,
  identitySettingsRedirects,
} from "./src/lib/navigation/legacy-dashboard-redirects";
import { PRIVATE_SALES_REDIRECTS } from "./src/lib/navigation/private-sales-redirects";

const workspaceRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

// Turnstile config-drift guard: when captcha is declared required for this deployment,
// a missing site key would render no widget while the API rejects every signup. Fail
// the build instead of shipping a silently broken registration flow.
if (
  process.env.NEXT_PUBLIC_TURNSTILE_REQUIRED === "1" &&
  !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
) {
  throw new Error(
    "NEXT_PUBLIC_TURNSTILE_REQUIRED=1 but NEXT_PUBLIC_TURNSTILE_SITE_KEY is unset — " +
      "captcha widgets cannot render and the API will reject all sign-ups. " +
      "Set the site key (or unset NEXT_PUBLIC_TURNSTILE_REQUIRED).",
  );
}

const nextConfig: NextConfig = {
  // The staff kit pages (`kit/page.kit.tsx`) are routes only in dev and in builds with
  // LAX_STAFF_KIT_PAGES=1 (the test image); deploy and size builds have none.
  pageExtensions: staffKitPageExtensions(),
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  // TEMPORARY, with the hydration diagnostic in instrumentation-client.ts. `env` values are always
  // inlined, so builds for any other origin (and builds with no origin, such as the route
  // JavaScript size check) drop the diagnostic branch entirely.
  env: {
    // Always defined at build (empty when no prefix is set), so the bundler folds `cookieName()` to
    // the plain cookie name and browser bundles carry nothing for it.
    NEXT_PUBLIC_COOKIE_NAME_PREFIX: process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "",
    HYDRATION_DIAGNOSTIC: process.env.NEXT_PUBLIC_WEB_ORIGIN === "https://test.lax.bid" ? "1" : "0",
  },
  reactStrictMode: true,
  transpilePackages: [
    "@auction/api",
    "@auction/marketing-ui",
    "@auction/staff-ui",
    "@auction/types",
    "@auction/ui",
  ],
  async headers() {
    return [
      {
        // Resized pictures vary by Accept (AVIF, WebP or JPEG at one URL). The App Platform edge
        // ignores `Vary: Accept` and would replay the first format it cached to every browser, so
        // keep shared caches that honour this header from storing them. Browsers ignore it, and
        // `Cache-Control` and `Vary` stay as Next sends them. The lax.bid Cloudflare zone rule that
        // caches /_next/image sets an explicit edge TTL, which takes precedence over this header,
        // so the zone still caches one copy per Accept.
        source: "/_next/image",
        headers: [{ key: "CDN-Cache-Control", value: "no-store" }],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/verify-identity/:path*",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self)",
          },
        ],
      },
      {
        source: "/onboarding/organisation/step/identity",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(self)",
          },
        ],
      },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Next 16 refuses to optimise a picture whose host resolves to a loopback address. Only the CI
    // home-page Lighthouse run sets this: it serves its fixture pictures from test.lax.bid mapped
    // to 127.0.0.1. Never set it in a deployed build.
    ...(process.env.HOME_LIGHTHOUSE_FIXTURES === "1" ? { dangerouslyAllowLocalIP: true } : {}),
    // Tailwind breakpoints + 2x retina ceiling; omit 2048/3840 (no container that wide).
    deviceSizes: [640, 768, 1024, 1280, 1536, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 192, 256, 384],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
      // LAX's own Spaces (production and test), never every Space. Fixed in code on purpose.
      ...LAX_MEDIA_HOSTS.map((hostname) => ({
        protocol: "https" as const,
        hostname,
        pathname: "/**",
      })),
      // Public-domain pictures used by the test environment's demo catalogue.
      {
        protocol: "https",
        hostname: "images.metmuseum.org",
        pathname: "/CRDImages/**",
      },
      {
        protocol: "https",
        hostname: "openaccess-cdn.clevelandart.org",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "test.lax.bid",
        pathname: "/demo/**",
      },
      ...LAX_MEDIA_DOMAINS.map((hostname) => ({
        protocol: "https" as const,
        hostname,
        pathname: "/**",
      })),
    ],
  },
  experimental: {
    optimizePackageImports: optimizedPackageImports("web"),
  },
  webpack(config, { isServer, dev }) {
    // CI size-measurement builds only: settles webpack ties in a fixed order (see the plugin).
    addSizeBuildDeterminism(config, { isServer, dev });
    keepNextLinkPassable(config, { isServer });
    if (!isServer && !dev) {
      lowerSharedChunkSize(config);
      addShellRoutesChunk(config);
      addToShellRoutesChunk(config, "shellSession", SHELL_SESSION_MODULES);
      addToShellRoutesChunk(config, "routeError", ROUTE_ERROR_MODULES);
      addToShellRoutesChunk(config, "kitPrimitives", KIT_PRIMITIVE_MODULES);
    }
    return config;
  },
  async redirects() {
    return [
      ...PRIVATE_SALES_REDIRECTS,
      ...LEGACY_DASHBOARD_REDIRECTS,
      ...identitySettingsRedirects(laxAccountOrigin()),
    ];
  },
};

/**
 * The route map and marketing chrome helpers are imported by the root layout, so every page
 * already loads them. Below the split threshold (`SHARED_CHUNK_MIN_SIZE`) they were otherwise copied into the
 * root layout and again into several shared chunks a page loads alongside it (account pages
 * carried three copies of `client-routes.ts`). One forced chunk ships them once.
 */
const SHELL_ROUTES_MODULE =
  /[\\/](?:apps[\\/]web[\\/]src[\\/]lib[\\/](?:navigation[\\/]client-routes|marketing[\\/]chrome)\.ts|packages[\\/]branding[\\/]dist[\\/]marketing-chrome\.js)$/;

function addShellRoutesChunk(config: { optimization?: { splitChunks?: unknown } }) {
  const splitChunks = config.optimization?.splitChunks;
  if (!splitChunks || typeof splitChunks !== "object") return;
  const groups = (splitChunks as { cacheGroups?: Record<string, unknown> }).cacheGroups;
  if (!groups) return;
  groups.shellRoutes = {
    test: (module: { nameForCondition?: () => string | null }) =>
      SHELL_ROUTES_MODULE.test(module.nameForCondition?.() ?? ""),
    name: "shell-routes",
    chunks: "all",
    priority: 20,
    enforce: true,
  };
}

/**
 * The session, consent, theme and bottom-bar modules the root layout and every group layout share
 * (auth session provider, consent context, theme cookie, the bottom tab bar and its button). They
 * sat in one shared chunk only while some page also used all of them: just over the split
 * threshold (`SHARED_CHUNK_MIN_SIZE`, then 20 KB). When the lot page stopped reading the session in the browser (CO-7: the page is
 * cached, the viewer comes from `/api/lots/:id/me`), that chunk fell apart and the modules were
 * copied into the root layout and again into the group layouts' chunk, about 6 KB more on every
 * public page. The forced shell chunk ships them once, whatever the pages use.
 */
const SHELL_SESSION_MODULES = [
  /[\\/]apps[\\/]web[\\/]src[\\/]lib[\\/]auth[\\/](?:auth-broadcast|auth-session-provider|use-app-session)\.tsx?$/,
  /[\\/]apps[\\/]web[\\/]src[\\/]lib[\\/]data[\\/]http[\\/]auth-session\.client\.ts$/,
  /[\\/]apps[\\/]web[\\/]src[\\/]lib[\\/]analytics[\\/](?:consent[\\/](?:categories|context)|registry|is-enabled|providers[\\/]gtm)\.tsx?$/,
  /[\\/]apps[\\/]web[\\/]src[\\/]lib[\\/]preferences[\\/](?:apply-theme-dom|resolve-theme|theme-cookie)\.ts$/,
  /[\\/]apps[\\/]web[\\/]src[\\/]lib[\\/](?:layout[\\/]bottom-chrome|ui[\\/]idle-preload|ui[\\/]run-when-idle)\.ts$/,
  /[\\/]apps[\\/]web[\\/]src[\\/]components[\\/]layout[\\/]signed-in-only\.tsx$/,
  /[\\/]packages[\\/]marketing-ui[\\/]dist[\\/](?:marketing-bottom-tab-bar|account-display-name|bottom-bar[\\/](?:bottom-slot|bottom-tab-config|bottom-toast-offset|use-bottom-bar-visibility))\.js$/,
  /[\\/]packages[\\/]ui[\\/]dist[\\/]components[\\/]ui[\\/](?:button|button-disabled-reason)\.js$/,
];

/**
 * What the root error boundary renders (the kit's route error state, its wording and its error
 * report), which every page loads with its frame. The group error boundaries render the same page;
 * below webpack's split threshold these modules would be copied into each boundary. The forced
 * shell chunk ships them once.
 */
const ROUTE_ERROR_MODULES = [
  /[\\/]apps[\\/]web[\\/]src[\\/]components[\\/]app[\\/]app-route-error\.tsx$/,
  /[\\/]apps[\\/]web[\\/]src[\\/]lib[\\/](?:auth[\\/]session-lookup-error|observability[\\/]use-report-route-error)\.ts$/,
  /[\\/]packages[\\/]ui[\\/]dist[\\/]lax[\\/](?:route-error-state|error-copy|button-link|empty-state)\.js$/,
  /[\\/]packages[\\/]ui[\\/]dist[\\/](?:lib[\\/]use-report-once|components[\\/]ui[\\/]lax-illustration)\.js$/,
  /[\\/]packages[\\/]branding[\\/]dist[\\/]product-names\.js$/,
];

/**
 * The kit primitives the root layout renders on every page: the LAX button and its variants, both
 * tooltips, the density context, the shared LAX class strings and `cn`. The account frame and the
 * account error boundaries render them too, and they shared one chunk with those only while the
 * rest of that chunk kept it over the split threshold (`SHARED_CHUNK_MIN_SIZE`, then 20 KB). When the overlay motion took dead
 * animation classes out of the kit, the chunks regrouped and these modules were copied into the
 * account frame and each error boundary again (3 to 9 KB more on account pages). The forced shell
 * chunk ships them once.
 */
const KIT_PRIMITIVE_MODULES = [
  /[\\/]packages[\\/]ui[\\/]dist[\\/]lax[\\/](?:button|button-variants|density|styles|tooltip|tooltip-primitives)\.js$/,
  /[\\/]packages[\\/]ui[\\/]dist[\\/](?:components[\\/]ui[\\/]tooltip|lib[\\/]utils)\.js$/,
];

/**
 * Puts the modules `patterns` match in the forced `shell-routes` chunk too. One chunk, not one per
 * group: every page loads it with the root layout anyway, and each extra start-up chunk counts
 * against webpack's initial request limit, which (when a page reaches it) makes webpack copy
 * shared modules into the page's own chunk instead.
 */
function addToShellRoutesChunk(
  config: { optimization?: { splitChunks?: unknown } },
  key: string,
  patterns: RegExp[],
) {
  const splitChunks = config.optimization?.splitChunks;
  if (!splitChunks || typeof splitChunks !== "object") return;
  const groups = (splitChunks as { cacheGroups?: Record<string, unknown> }).cacheGroups;
  if (!groups) return;
  groups[key] = {
    test: (module: { nameForCondition?: () => string | null }) =>
      patterns.some((pattern) => pattern.test(module.nameForCondition?.() ?? "")),
    name: "shell-routes",
    chunks: "all",
    priority: 20,
    enforce: true,
  };
}

// Skip Sentry webpack plugin locally when no DSN is configured.
const hasSentry = Boolean(process.env.SENTRY_DSN_WEB || process.env.NEXT_PUBLIC_SENTRY_DSN_WEB);

const sentryBuildOptions = {
  org: resolveSentryOrg(),
  project: process.env.SENTRY_PROJECT ?? "lax-dev-web",
  // Show the plugin's upload log whenever a token is present (the image build sets no CI flag), so
  // a skipped or failed source map upload is visible in the build log instead of silent.
  silent: !process.env.CI && !process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  tunnelRoute: "/sentry-tunnel",
  automaticVercelMonitors: false,
  // Upload the browser source maps, then delete them: they must never reach `.next/static`, which
  // the image serves.
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  webpack: {
    // Strip the SDK's debug logging from every bundle (`__SENTRY_DEBUG__ = false`); it only
    // prints with `debug: true`, which no build sets. Tracing code stays: the account and staff
    // areas keep browser tracing (see `src/lib/observability/sentry-client-options.ts`).
    treeshake: { removeDebugLogging: true },
  },
  // CI size-measurement builds (ROUTE_JS_SIZE_BUILD=1, see docs/engineering/route-js-budgets.md)
  // get one fixed release name instead of the commit SHA, so the release string inlined in the
  // client bundle is the same for a PR and its base. Deploy builds never set the flag.
  ...(process.env.ROUTE_JS_SIZE_BUILD === "1" ? { release: { name: "route-js-size-build" } } : {}),
  ...(process.env.SENTRY_AUTH_TOKEN ? { authToken: process.env.SENTRY_AUTH_TOKEN } : {}),
};

const finalConfig = hasSentry ? withSentryConfig(nextConfig, sentryBuildOptions) : nextConfig;

/**
 * `ANALYZE=true next build` writes the bundle report (`ANALYZE_MODE=json` for stats, otherwise
 * the interactive treemap). The analyzer is required only then, so a normal build and every
 * runtime never load it, and the config stays a plain object that tests can read.
 */
function withBundleAnalyzer(config: NextConfig): NextConfig {
  if (process.env.ANALYZE !== "true") return config;
  const analyzer = createRequire(import.meta.url)("@next/bundle-analyzer") as (options: {
    enabled: boolean;
    analyzerMode: "json" | "static";
    openAnalyzer: boolean;
  }) => (config: NextConfig) => NextConfig;
  return analyzer({
    enabled: true,
    analyzerMode: process.env.ANALYZE_MODE === "json" ? "json" : "static",
    openAnalyzer: false,
  })(config);
}

export default withBundleAnalyzer(finalConfig);
