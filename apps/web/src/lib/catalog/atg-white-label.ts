const DEFAULT_WHITE_LABEL_URL = "https://auctions.lax.bid";

/** Where bidding on ATG-run sales takes place. Configurable per environment. */
export function atgWhiteLabelUrl(): URL {
  const configured = process.env.ATG_WHITE_LABEL_BASE_URL?.trim();
  try {
    return new URL(configured || DEFAULT_WHITE_LABEL_URL);
  } catch {
    return new URL(DEFAULT_WHITE_LABEL_URL);
  }
}
