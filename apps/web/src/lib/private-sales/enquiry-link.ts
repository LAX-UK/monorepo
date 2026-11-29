import { PRIVATE_SALES_PATH } from "@/lib/marketing/private-sales";

/** The longest "about" text the enquiry form accepts from the address. */
export const ENQUIRY_ABOUT_MAX_LENGTH = 200;

/** What a work is called in a prefilled enquiry: "Lot 12: Title", or just the title. */
export function lotEnquiryAbout(lot: {
  lotNumber?: number | null | undefined;
  title?: string | null | undefined;
}): string | null {
  const title = lot.title?.trim();
  if (!title) return null;
  return lot.lotNumber == null ? title : `Lot ${lot.lotNumber}: ${title}`;
}

/**
 * The "I'm looking for" box's starting text from the address: control characters and runs of
 * space folded to one space, trimmed, capped at 200 characters (whole code points), or empty.
 */
export function parseEnquiryAbout(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...text].slice(0, ENQUIRY_ABOUT_MAX_LENGTH).join("").trim();
}

/**
 * The private-sale enquiry, on its buying path, with the work named. Without a name the link is
 * the plain buying enquiry.
 */
export function buyEnquiryHref(about: string | null): string {
  const query = new URLSearchParams({ path: "buy" });
  const text = about === null ? "" : parseEnquiryAbout(about);
  if (text) query.set("about", text);
  return `${PRIVATE_SALES_PATH}?${query.toString()}`;
}
