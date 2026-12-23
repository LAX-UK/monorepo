/**
 * Where the measured page's pictures come from. The page loads pictures through the web app's
 * image route, so a source is the `url` parameter of a `/_next/image` request; a plain absolute
 * `src` counts too. Used on the page HTML before measuring and on each Lighthouse report after.
 */
import { FIXTURE_ORIGIN } from "./fixtures.mjs";

const IMAGE_ROUTE = /\/_next\/image\?url=([^&"'\s\\]+)/g;
const IMAGE_ROUTE_URL = /\/_next\/image\?url=(?:[^"'\s,\\]|\\u0026)+/g;
const ABSOLUTE_SRC = /\bsrc="(https?:\/\/[^"]+)"/g;

/** HTML attributes escape `&` as `&amp;`; the inline React payload escapes it as `\u0026`. */
const unescapeHtml = (value) => value.replace(/&amp;/g, "&").replace(/\\u0026/g, "&");
const decode = (value) => decodeURIComponent(unescapeHtml(value));

/** The distinct image-route URLs (path and query) the page HTML names, ready to request. */
export function imageRouteUrlsInHtml(html) {
  return [...new Set((html.match(IMAGE_ROUTE_URL) ?? []).map(unescapeHtml))];
}

/** The distinct picture sources named in the page HTML. */
export function imageSourcesInHtml(html) {
  const sources = new Set();
  for (const [, encoded] of html.matchAll(IMAGE_ROUTE)) sources.add(decode(encoded));
  for (const [, url] of html.matchAll(ABSOLUTE_SRC)) {
    if (!url.includes("/_next/image?")) sources.add(decode(url));
  }
  return [...sources];
}

/** The `url` behind one image-route request, or null when the request is not the image route. */
export function imageRouteSource(requestUrl) {
  try {
    const url = new URL(requestUrl);
    return url.pathname === "/_next/image" ? url.searchParams.get("url") : null;
  } catch {
    return null;
  }
}

/** The host a picture source is fetched from; root-relative sources are the web app itself. */
export function sourceHost(source) {
  if (source.startsWith("/")) return "web app (public folder)";
  try {
    return new URL(source).host;
  } catch {
    return source;
  }
}

/** Sources that are neither the fixtures nor the web app's own public folder. */
export function foreignSources(sources) {
  return sources.filter(
    (source) =>
      !source.startsWith(`${FIXTURE_ORIGIN}/`) &&
      !(source.startsWith("/") && !source.startsWith("//")),
  );
}

/**
 * The image-route requests in one Lighthouse report (`network-requests` audit): source, HTTP
 * status, and host. A status other than 200 means the picture never reached the page.
 */
export function imageRequestsInReport(lhr) {
  const items = lhr?.audits?.["network-requests"]?.details?.items ?? [];
  return items.flatMap((item) => {
    const source = imageRouteSource(item.url);
    if (!source) return [];
    return [{ source, host: sourceHost(source), statusCode: item.statusCode }];
  });
}

/** Every request host in one report, with counts, for the log. */
export function requestHostsInReport(lhr) {
  const counts = {};
  for (const item of lhr?.audits?.["network-requests"]?.details?.items ?? []) {
    let host;
    try {
      host = new URL(item.url).host;
    } catch {
      host = "(data/blob)";
    }
    counts[host] = (counts[host] ?? 0) + 1;
  }
  return counts;
}

/** What is wrong with the pictures in a set of reports: foreign sources, failed loads, none. */
export function imageProblems(reports) {
  const requests = reports.flatMap(imageRequestsInReport);
  const problems = [];
  const foreign = [...new Set(foreignSources(requests.map((r) => r.source)).map(sourceHost))];
  if (foreign.length > 0) problems.push(`pictures loaded from ${foreign.join(", ")}`);
  const failed = requests.filter((r) => r.statusCode !== 200);
  if (failed.length > 0) {
    const codes = [...new Set(failed.map((r) => r.statusCode))].join(", ");
    problems.push(`${failed.length} picture request(s) failed (HTTP ${codes})`);
  }
  if (requests.length === 0) problems.push("no picture was loaded");
  return problems;
}
