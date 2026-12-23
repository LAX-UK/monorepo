import type { LaxOperatedProduct } from "@auction/branding";
import { LEGAL_DOCUMENT_NAMES, legalDocumentNamesFor } from "./legal/legal-document-names.js";
import type { MarketingFooterColumn, MarketingFooterLink } from "./marketing-footer.js";

/**
 * The names every LAX footer uses for its legal links. Both companies give their terms and their
 * privacy notice the same name, so those two need no product; the cookie document's name does
 * (see `legalDocumentNamesFor`).
 */
export const FOOTER_LEGAL = {
  columnTitle: "Legal",
  index: "Legal and policies",
  terms: LEGAL_DOCUMENT_NAMES["london-auction-xchange"].terms,
  privacy: LEGAL_DOCUMENT_NAMES["london-auction-xchange"].privacy,
  /** Bid's shipping page; the legal hub lists it, and a product with no such page leaves it out. */
  shipping: "Shipping & logistics",
  cookiePreferences: "Cookie settings",
} as const;

/**
 * Where the "Cookie settings" link of a footer points on a product that opens its settings in
 * place; Bid opens its dialog from the same link with a button.
 */
export const COOKIE_SETTINGS_HASH = "#cookie-settings";

const LEGAL_LINK_ORDER = [
  "index",
  "terms",
  "privacy",
  "cookies",
  "shipping",
  "cookiePreferences",
] as const;

type FooterLegalLink = (typeof LEGAL_LINK_ORDER)[number];

type FooterLegalHrefs = {
  /** Where every policy is listed. */
  index?: string | undefined;
  terms?: string | undefined;
  privacy?: string | undefined;
  cookies?: string | undefined;
  /** Shipping and logistics, for a product that publishes it. */
  shipping?: string | undefined;
  /** Reopens the consent choices. */
  cookiePreferences?: string | undefined;
};

/**
 * The Legal column of a LAX footer: the index of every policy, then terms, privacy, cookies and shipping,
 * each by the name the company that runs `product` gives it. Each product says where those live;
 * a link it has no page for is left out, and the column is `null` when nothing is left. The full
 * list stays one click away, behind the index.
 */
export function buildFooterLegalColumn(
  product: LaxOperatedProduct,
  hrefs: FooterLegalHrefs,
): MarketingFooterColumn | null {
  const names = legalDocumentNamesFor(product);
  const labels: Readonly<Record<FooterLegalLink, string>> = {
    index: FOOTER_LEGAL.index,
    terms: names.terms,
    privacy: names.privacy,
    cookies: names.cookies,
    shipping: FOOTER_LEGAL.shipping,
    cookiePreferences: FOOTER_LEGAL.cookiePreferences,
  };
  const links: MarketingFooterLink[] = LEGAL_LINK_ORDER.flatMap((key) => {
    const href = hrefs[key];
    return href ? [{ label: labels[key], href }] : [];
  });
  if (links.length === 0) return null;
  return { id: "legal", title: FOOTER_LEGAL.columnTitle, links };
}
