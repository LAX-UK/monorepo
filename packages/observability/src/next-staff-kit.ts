/**
 * The staff kit reference pages (`kit/page.kit.tsx` in apps/web and apps/shop-admin) are routes only
 * when the build opts in, so a production build and CI's route-size builds contain no kit pages and
 * every other route is byte-identical to a build without them. Each app's `next.config.ts` passes
 * its `pageExtensions` through `staffKitPageExtensions`.
 *
 * The kit is on in:
 * - `next dev` (NODE_ENV is not "production"), so designers can open it locally;
 * - builds made with `LAX_STAFF_KIT_PAGES=1`, which the test image build sets for web and shop-admin.
 *
 * It is never on in a size-measurement build (`ROUTE_JS_SIZE_BUILD=1`), whatever else is set.
 */

const DEFAULT_PAGE_EXTENSIONS = ["tsx", "ts", "jsx", "js"] as const;

/** True when the staff kit pages should be routes for this build. */
export function staffKitPagesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.ROUTE_JS_SIZE_BUILD === "1") return false;
  if (env.LAX_STAFF_KIT_PAGES === "1") return true;
  return env.NODE_ENV !== "production";
}

/** Next's `pageExtensions`, plus `kit.tsx` when the staff kit pages are on. */
export function staffKitPageExtensions(env: NodeJS.ProcessEnv = process.env): string[] {
  return staffKitPagesEnabled(env)
    ? [...DEFAULT_PAGE_EXTENSIONS, "kit.tsx"]
    : [...DEFAULT_PAGE_EXTENSIONS];
}
