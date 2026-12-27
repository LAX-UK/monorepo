import { type LaxOperatedProduct, type LegalEntityId, legalEntityFor } from "@auction/branding";

/** The documents a footer, a settings page, a cookie banner or a sign-up line links by name. */
export type LegalDocumentKind = "terms" | "privacy" | "cookies";

export type LegalDocumentNames = Readonly<Record<LegalDocumentKind, string>>;

/**
 * What each company calls its documents, written once and used wherever a link names one. A name
 * is the company's own document title in sentence case, or the shortest form of it that the
 * document itself uses:
 * - "Terms": both companies' terms call themselves "these Terms" (Bid's page is titled
 *   "Conditions of business"; London Art Exchange's "Website and gallery sale terms").
 * - "Privacy notice": the title both companies publish.
 * - Cookies: London Auction Xchange publishes a "Cookie policy"; London Art Exchange a "Cookie
 *   notice" (titled "Cookie notice and preference controls"). Each keeps its own word.
 */
export const LEGAL_DOCUMENT_NAMES: Readonly<Record<LegalEntityId, LegalDocumentNames>> = {
  "london-auction-xchange": {
    terms: "Terms",
    privacy: "Privacy notice",
    cookies: "Cookie policy",
  },
  "london-art-exchange": {
    terms: "Terms",
    privacy: "Privacy notice",
    cookies: "Cookie notice",
  },
};

/**
 * The full title each company gives a document, in sentence case: the heading of its page and
 * the name its breadcrumb and tab use. A link or menu entry uses the shorter `LEGAL_DOCUMENT_NAMES`.
 */
export const LEGAL_DOCUMENT_TITLES: Readonly<Record<LegalEntityId, LegalDocumentNames>> = {
  "london-auction-xchange": {
    terms: "Conditions of business",
    privacy: "Privacy notice",
    cookies: "Cookie policy",
  },
  "london-art-exchange": {
    terms: "Website and gallery sale terms",
    privacy: "Privacy notice",
    cookies: "Cookie notice and preference controls",
  },
};

/** The names of the documents published by the company that runs `product`. */
export function legalDocumentNamesFor(product: LaxOperatedProduct): LegalDocumentNames {
  return LEGAL_DOCUMENT_NAMES[legalEntityFor(product).id];
}

/** The full titles of the documents published by the company that runs `product`. */
export function legalDocumentTitlesFor(product: LaxOperatedProduct): LegalDocumentNames {
  return LEGAL_DOCUMENT_TITLES[legalEntityFor(product).id];
}

/** A document name inside a sentence: "Read the cookie notice". */
export function legalDocumentNameInSentence(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1);
}
