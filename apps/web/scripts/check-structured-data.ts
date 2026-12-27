/**
 * Render-level structured-data check: fetches Home, one sale page and one lot page from a
 * running web app and validates the JSON-LD in each, plus the image entries in /sitemap.xml.
 * Talks only to the app at PLAYWRIGHT_BASE_URL (default http://localhost:3000), never to Google.
 * Fails on a missing required property, invalid JSON or a bad image:loc; warnings are printed.
 */
import {
  type Report,
  validateHtml,
  validateSitemapXml,
} from "../src/lib/seo/structured-data-check/validate";

const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function get(path: string): Promise<string> {
  const res = await fetch(`${baseUrl}${path}`);
  if (!res.ok) throw new Error(`GET ${path} answered ${res.status}`);
  return res.text();
}

/**
 * First path shaped `/<segment>/<slug>/<id>` in a page's links or a sitemap's `<loc>`s. The
 * sitemap alone is not enough: it is built from the API, which can be empty when the app is built.
 */
function firstPath(source: string, segment: string): string | null {
  const re = new RegExp(
    `(?:href="|<loc>)(?:https?://[^/"<]+)?(/${segment}/[^/"<?#]+/[^/"<?#]+)/?["<]`,
  );
  return re.exec(source)?.[1] ?? null;
}

async function tryGet(path: string): Promise<string> {
  try {
    return await get(path);
  } catch {
    return "";
  }
}

const failures: string[] = [];
const merge = (report: Report) => {
  for (const w of report.warnings) console.warn(`warn  ${w.path}: ${w.message}`);
  for (const e of report.errors) {
    console.error(`error ${e.path}: ${e.message}`);
    failures.push(`${e.path}: ${e.message}`);
  }
};

const sitemap = await get("/sitemap.xml");
const home = await get("/");
const salesIndex = await tryGet("/sales");
const salePage = firstPath(home + salesIndex + sitemap, "sales");
const saleHtml = salePage ? await tryGet(salePage) : "";
const pages: [string, string | null, string][] = [
  ["home", "/", home],
  ["sale", salePage, saleHtml],
  ["lot", firstPath(saleHtml + home + sitemap, "lot"), ""],
];
for (const [label, path, html] of pages) {
  if (!path) {
    failures.push(`${label}: no ${label} page in the sitemap to check`);
    console.error(`error ${label}: no ${label} page in the sitemap to check`);
    continue;
  }
  console.log(`checking ${label} ${path}`);
  merge(validateHtml(html || (await get(path)), `${label} ${path}`));
}
merge(validateSitemapXml(sitemap, "sitemap.xml"));

if (failures.length > 0) {
  console.error(`\nStructured data check failed: ${failures.length} error(s).`);
  process.exit(1);
}
console.log("Structured data check passed.");
