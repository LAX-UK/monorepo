import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONDITIONS_OF_BUSINESS_PART_C } from "@/lib/legal/conditions-of-business-part-c";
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
  "components/marketing/faq/faq-data.ts",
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

  it("the lot page's shipping link and the legal hub description are sentence case", () => {
    const lot = readFileSync(
      path.join(SRC, "components/sections/artwork/redesign/lot-details-inline.tsx"),
      "utf8",
    );
    expect(lot).toContain("Shipping &amp; logistics");
    expect(lot).not.toContain("Shipping &amp; Logistics");
    const legal = readFileSync(path.join(SRC, "app/(marketing)/legal/page.tsx"), "utf8");
    expect(legal).toContain("Conditions of business, privacy notice, shipping & logistics");
    expect(legal).not.toMatch(/Privacy Notice|Shipping & Logistics|Conditions of Business/);
  });

  it("keeps Part C's heading word for word: it is the versioned consignment agreement", () => {
    // Part C is also the consignment agreement sellers accept (version 1), so its text changes
    // only with legal sign-off, like the numbered clause headings.
    expect(CONDITIONS_OF_BUSINESS_PART_C[0]?.title).toBe(
      "Part C — Conditions for Sellers and Consignors",
    );
  });

  it("flags a Title Case heading", () => {
    expect(titleCaseWords("Typical Lead Times")).toEqual(["Lead", "Times"]);
    expect(titleCaseWords("About LAX Bid")).toEqual([]);
    expect(titleCaseWords("Part A — General conditions")).toEqual([]);
  });
});
