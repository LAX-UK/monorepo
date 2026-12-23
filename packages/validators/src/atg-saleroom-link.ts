import { z } from "zod";

/** The one host a sale's the-saleroom link may point at. Anything else is refused, never followed. */
export const THE_SALEROOM_HOST = "www.the-saleroom.com";

/** Room for a long catalogue address with its query; far above any real one. */
export const THE_SALEROOM_LINK_MAX_LENGTH = 500;

/**
 * A the-saleroom address as it is stored and shown: `https` on `www.the-saleroom.com`, with no
 * sign-in details and no port. Returns the normalised address, or null for anything else. Used on
 * staff input and again on what a public page reads, so a bad value can never become a link.
 */
export function parseTheSaleroomLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "") return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const allowed =
    url.protocol === "https:" &&
    url.hostname === THE_SALEROOM_HOST &&
    url.port === "" &&
    url.username === "" &&
    url.password === "";
  // The stored address is the normalised one, so its length is checked after parsing.
  return allowed && url.href.length <= THE_SALEROOM_LINK_MAX_LENGTH ? url.href : null;
}

export const THE_SALEROOM_LINK_ERROR = `Use a link that starts with https://${THE_SALEROOM_HOST}/`;

/** Staff input: a valid address, or null to remove the link. A blank box clears it. */
export const theSaleroomLinkInputSchema = z
  .union([z.string(), z.null()])
  .transform((value, ctx): string | null => {
    if (value === null || value.trim() === "") return null;
    const link = parseTheSaleroomLink(value);
    if (link === null) {
      ctx.addIssue({ code: "custom", message: THE_SALEROOM_LINK_ERROR });
      return z.NEVER;
    }
    return link;
  });
