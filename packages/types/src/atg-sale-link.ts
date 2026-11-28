/** Where bidding on ATG-run sales takes place when no other White Label address is configured. */
export const ATG_DEFAULT_WHITE_LABEL_URL = "https://auctions.lax.bid";

/** Longest address staff may save for a sale's page on LAX Auctions. */
export const ATG_SALE_LINK_MAX_LENGTH = 300;

export type AtgSaleLinkRefusal = "empty" | "too_long" | "invalid" | "not_https" | "wrong_site";

export type AtgSaleLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: AtgSaleLinkRefusal };

/** What staff are told for each refusal; the one place the wording lives. */
export const ATG_SALE_LINK_REFUSAL_MESSAGE: Readonly<Record<AtgSaleLinkRefusal, string>> = {
  empty: "Enter the sale's address on LAX Auctions.",
  too_long: "That address is too long.",
  invalid: "That isn't a web address.",
  not_https: "The address must start with https://.",
  wrong_site: "The address must be a page on the LAX Auctions site.",
};

/**
 * A sale's page on the White Label, as the public buttons may link to it: https, on the White
 * Label's own host, with no sign-in details or other port, and no fragment. Nothing else is
 * accepted, so a saved address can never send a visitor to another site. The one rule for
 * saving the address and for reading it back.
 */
export function parseAtgSaleLink(raw: string, whiteLabelBaseUrl: string): AtgSaleLinkResult {
  const text = raw.trim();
  if (text.length === 0) return { ok: false, reason: "empty" };
  if (text.length > ATG_SALE_LINK_MAX_LENGTH) return { ok: false, reason: "too_long" };
  let link: URL;
  let site: URL;
  try {
    link = new URL(text);
    site = new URL(whiteLabelBaseUrl);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (link.protocol !== "https:") return { ok: false, reason: "not_https" };
  const sameSite =
    link.hostname === site.hostname &&
    link.port === site.port &&
    link.username === "" &&
    link.password === "";
  if (!sameSite) return { ok: false, reason: "wrong_site" };
  return { ok: true, url: `${link.origin}${link.pathname}${link.search}` };
}
