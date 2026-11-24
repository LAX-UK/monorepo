import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Bid's policy pages title their headings in sentence case, as Shop and lax.art do (CSW-107).
 * Words after the first stay lowercase unless they are a name or an acronym.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, "../..");

const PROPER = new Set([
  "LAX",
  "Bid",
  "FAQ",
  "UK",
  "VAT",
  "European",
  "Union",
  "North",
  "America",
  "Asia",
  "Pacific",
  "A",
  "B",
  "C",
  "D",
]);

/** Page titles, table-of-contents labels, section headings and table headers. */
const HEADING_PATTERNS = [
  /\btitle[=:]\s*"([^"]+)"/g,
  /\blabel:\s*"([^"]+)"/g,
  /\bbreadcrumbName:\s*"([^"]+)"/g,
  /<LegalH2[^>]*>\s*([^<{]+?)\s*<\/LegalH2>/g,
  /<th[^>]*>([^<]+)<\/th>/g,
  /<SheetTitle[^>]*>([^<]+)<\/SheetTitle>/g,
];

const FILES = [
  "app/(marketing)/faq/page.tsx",
  "app/(marketing)/about/page.tsx",
  "app/(marketing)/contact/page.tsx",
  "app/(marketing)/shipping/page.tsx",
  "app/(marketing)/privacy/page.tsx",
  "components/marketing/policy-routes.ts",
  "components/sections/artwork/onsite/onsite-venue-drawer.tsx",
];

/**
 * The terms page: its table of contents and its part headings. Numbered clause headings in the
 * terms and the privacy notice are legal text with defined terms, so they are left as they are.
 */
const TERMS = "app/(marketing)/terms/page.tsx";

/** Capitalised words after the first of each phrase (a spaced dash starts a new phrase). */
function titleCaseWords(heading: string): string[] {
  return heading
    .replace(/&amp;/g, "&")
    .split(/\s[—–]\s/)
    .flatMap((phrase) =>
      phrase
        .split(/[\s/-]+/)
        .filter(Boolean)
        .slice(1),
    )
    .filter((w) => /^[A-Z][a-z]/.test(w) && !PROPER.has(w.replace(/[^\w]/g, "")));
}

function headingsIn(relativePath: string): string[] {
  const text = readFileSync(path.join(SRC, relativePath), "utf8");
  return HEADING_PATTERNS.flatMap((p) =>
    [...text.matchAll(p)].map((m) => (m[1] ?? "").trim()),
  ).filter((h) => !/^\d+\./.test(h));
}

describe("Bid policy headings are sentence case (CSW-107)", () => {
  it.each(FILES)("%s has no Title Case headings", (file) => {
    const offenders = headingsIn(file).filter((h) => titleCaseWords(h).length > 0);
    expect(offenders).toEqual([]);
  });

  it("the terms contents and part headings are sentence case", () => {
    expect(headingsIn(TERMS).filter((h) => titleCaseWords(h).length > 0)).toEqual([]);
  });

  it("flags a Title Case heading", () => {
    expect(titleCaseWords("Typical Lead Times")).toEqual(["Lead", "Times"]);
    expect(titleCaseWords("About LAX Bid")).toEqual([]);
    expect(titleCaseWords("Part A — General conditions")).toEqual([]);
  });
});
