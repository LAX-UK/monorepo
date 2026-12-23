/**
 * Pure rules for verifying the LAX Art legacy-redirect layer against the crawl inventory and
 * gold list. Two modes:
 *  - `legacy`: same-host cutover (www.thelax.art served by the Art app). The importer's redirect
 *    map is the expectation; unmapped paths must be served in place.
 *  - `host-move`: thelax.art → lax.art. The rows of `thelax-art-redirects.json` are the
 *    expectation; every row, `/` included, must be one 301 to its `to` on the new origin.
 */
import { extractSeo, parseLegacyHtml } from "./legacy-thelax-extract.mjs";

/** Destinations that absorb many unrelated legacy URLs; Google may treat these as soft 404s. */
export const GENERIC_DESTINATIONS = new Set([
  "/artworks",
  "/paintings",
  "/prints",
  "/sculptures",
  "/artists",
  "/exhibitions",
  "/collector-hub",
  "/art-hub",
]);

/**
 * lax.art pages that moved to another LAX product, keyed by their old path, with the path they
 * now have there. Mirrors the Shop entries of RETIRED_ART_ROUTES in
 * apps/art/src/lib/routing/retired-art-routes.ts; the product's origin differs per environment.
 */
export const PAGES_MOVED_TO_ANOTHER_PRODUCT = new Map([["/prints", "/artworks"]]);

export function isExternalTarget(target) {
  return /^https?:\/\//.test(target);
}

/**
 * Expected final URL for a legacy path (query ignored, the old CMS params are dropped).
 * Unmapped paths must be served in place by a real route (e.g. `/`, `/paintings`). A path, mapped
 * or not, that lands on a page now in another product redirects there in the same single hop.
 */
export function expectedLegacyTarget(legacyPath, redirects) {
  const pathname = new URL(legacyPath, "https://legacy.invalid").pathname;
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const target = redirects[path] ?? redirects[path.toLowerCase()];
  const moved = PAGES_MOVED_TO_ANOTHER_PRODUCT.get(target ?? path);
  if (moved) return { path: moved, redirect: true, anotherProduct: true };
  return target ? { path: target, redirect: true } : { path, redirect: false };
}

/** Inventory (status 200 on the old site) plus gold-list paths, deduplicated, inventory first. */
export function buildVerificationTargets({ inventory, gold, redirects }) {
  const byPath = new Map();
  const add = (path, source, family) => {
    const existing = byPath.get(path);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      return;
    }
    byPath.set(path, {
      path,
      family: family ?? "unknown",
      sources: [source],
      expected: expectedLegacyTarget(path, redirects),
    });
  };
  for (const entry of inventory?.entries ?? []) {
    if (entry.status === 200) add(entry.path, "inventory", entry.family);
  }
  for (const entry of gold?.entries ?? []) add(entry.path, "gold");
  return [...byPath.values()];
}

/**
 * Drops `--` separators that `pnpm <script> -- --flag` passes through literally; `parseArgs`
 * would otherwise treat every flag after it as a positional and throw.
 */
export function stripArgSeparators(argv) {
  return argv.filter((arg) => arg !== "--");
}

function normalizedPath(legacyPath) {
  const url = new URL(legacyPath, "https://legacy.invalid");
  const { pathname } = url;
  return {
    path: pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname,
    search: url.search,
  };
}

/** A row's or mapping's target, with pages now in another product resolved to their new path. */
function redirectTo(target) {
  const moved = PAGES_MOVED_TO_ANOTHER_PRODUCT.get(target);
  return moved
    ? { path: moved, redirect: true, anotherProduct: true }
    : { path: target, redirect: true };
}

/**
 * Expected final URL for a path on thelax.art after the host move. Matching is on the path only
 * (case and trailing slash ignored), as the middleware does. A path with no row goes to its
 * imported media copy (`/uds/…`) or keeps its path and query on the new origin.
 */
export function expectedHostMoveTarget(legacyPath, rowsByPath, redirects = {}) {
  const { path, search } = normalizedPath(legacyPath);
  const to = rowsByPath.get(path) ?? rowsByPath.get(path.toLowerCase());
  if (to) return redirectTo(to);
  const media = path.startsWith("/uds/") ? redirects[path] : undefined;
  if (media) return redirectTo(media);
  const kept = redirectTo(path);
  return kept.anotherProduct || !search ? kept : { ...kept, search };
}

/** Path-only lookup of the data file's rows; the first row for a path wins. */
export function hostMoveRowsByPath(rows) {
  const byPath = new Map();
  for (const row of rows) {
    const path = row.from.split("?")[0];
    if (!byPath.has(path)) byPath.set(path, row.to);
  }
  return byPath;
}

/**
 * Every row of the host-move data file (requested exactly as listed, query included) plus
 * gold-list paths, deduplicated. Each row is expected to answer one 301 to its own `to`.
 */
export function buildHostMoveTargets({ data, gold, redirects }) {
  const rowsByPath = hostMoveRowsByPath(data.rows);
  const byPath = new Map();
  for (const row of data.rows) {
    byPath.set(row.from, {
      path: row.from,
      family: row.type,
      sources: ["data-file"],
      expected: redirectTo(row.to),
    });
  }
  for (const entry of gold?.entries ?? []) {
    const existing = byPath.get(entry.path);
    if (existing) {
      if (!existing.sources.includes("gold")) existing.sources.push("gold");
      continue;
    }
    byPath.set(entry.path, {
      path: entry.path,
      family: "unknown",
      sources: ["gold"],
      expected: expectedHostMoveTarget(entry.path, rowsByPath, redirects),
    });
  }
  return [...byPath.values()];
}

const fail = (issue) => ({ outcome: "fail", issues: [issue] });

/**
 * Outcome of the first response to a legacy URL. An unmapped URL that 404s was retired on
 * purpose by the importer (no equivalent page); that is only a failure for gold-list URLs,
 * which carry traffic or backlinks and must land somewhere.
 */
export function checkRedirectHop(response, target, canonicalOrigin) {
  const { expected } = target;
  if (expected.anotherProduct)
    return checkMovedToAnotherProduct(response, expected, canonicalOrigin);
  if (!expected.redirect) {
    if (response.status === 200) return { outcome: "pass", issues: [] };
    if (response.status === 404 || response.status === 410) {
      const issue = `retired: unmapped and ${response.status}`;
      return target.sources.includes("gold")
        ? fail(`gold URL ${issue}`)
        : { outcome: "retired", issues: [issue] };
    }
    return fail(`unmapped: not served in place (${response.status})`);
  }
  if (response.status !== 301) {
    return fail(
      `expected 301, got ${response.status}${response.location ? ` -> ${response.location}` : ""}`,
    );
  }
  if (!response.location) return fail("301 without Location");
  const location = new URL(response.location, canonicalOrigin);
  const want = new URL(expected.path, canonicalOrigin);
  want.search = expected.search ?? "";
  if (
    location.origin === want.origin &&
    location.pathname === want.pathname &&
    location.search === want.search
  ) {
    return { outcome: "pass", issues: [] };
  }
  return fail(`redirects to ${location.toString()}, expected ${want.toString()}`);
}

/** One permanent redirect (301 or 308) to the page's path on another product's origin. */
function checkMovedToAnotherProduct(response, expected, canonicalOrigin) {
  if (response.status !== 301 && response.status !== 308) {
    return fail(
      `expected a permanent redirect to another product, got ${response.status}${response.location ? ` -> ${response.location}` : ""}`,
    );
  }
  if (!response.location) return fail(`${response.status} without Location`);
  const location = new URL(response.location, canonicalOrigin);
  if (
    location.origin !== new URL(canonicalOrigin).origin &&
    location.pathname === expected.path &&
    location.search === ""
  ) {
    return { outcome: "pass", issues: [] };
  }
  return fail(`redirects to ${location.toString()}, expected ${expected.path} on another product`);
}

function hasNoindex(value) {
  return /\bnoindex\b/i.test(value ?? "");
}

/**
 * Issues for the final destination: exactly one hop (200, no further redirect), a
 * self-referencing canonical, indexable, and a non-empty title and meta description.
 */
export function checkDestination(response, destinationUrl, { allowNoindex = false } = {}) {
  if (response.status >= 300 && response.status < 400) {
    return [`redirect chain: destination ${response.status} -> ${response.location ?? "?"}`];
  }
  if (response.status !== 200) return [`destination returned ${response.status}`];
  const seo = extractSeo(parseLegacyHtml(response.body ?? ""));
  const issues = [];
  const expectedCanonical = new URL(destinationUrl).toString();
  if (!seo.canonical) issues.push("missing canonical");
  else if (new URL(seo.canonical, destinationUrl).toString() !== expectedCanonical) {
    issues.push(`canonical ${seo.canonical} is not self-referencing (${expectedCanonical})`);
  }
  if (!allowNoindex && (hasNoindex(seo.robots) || hasNoindex(response.robotsHeader))) {
    issues.push("destination is noindex");
  }
  if (!seo.title) issues.push("missing title");
  if (!seo.description) issues.push("missing meta description");
  return issues;
}

/** Non-blocking parity gaps worth an owner decision before cutover. */
export function parityGaps(targets) {
  const fanIn = new Map();
  for (const target of targets) {
    if (!target.expected?.redirect) continue;
    const list = fanIn.get(target.expected.path) ?? [];
    list.push(target.path);
    fanIn.set(target.expected.path, list);
  }
  const gaps = [];
  for (const target of targets) {
    if (!target.expected?.redirect) continue;
    if (GENERIC_DESTINATIONS.has(target.expected.path)) {
      gaps.push({
        path: target.path,
        kind: "generic-destination",
        detail: `${target.family} page lands on listing ${target.expected.path}`,
      });
    }
  }
  for (const [destination, sources] of fanIn) {
    if (sources.length > 1 && !GENERIC_DESTINATIONS.has(destination)) {
      gaps.push({
        path: destination,
        kind: "many-to-one",
        detail: `${sources.length} legacy URLs share this destination`,
      });
    }
  }
  return gaps;
}
