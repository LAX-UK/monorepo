import { whiteLabelBaseUrl, whiteLabelHost } from "@auction/validators";

/** Where bidding on ATG-run sales takes place. Configurable per environment. */
export function atgWhiteLabelUrl(): URL {
  return whiteLabelBaseUrl(process.env.ATG_WHITE_LABEL_BASE_URL);
}

/** The white-label host: the only host a sale link may name, and the tenant sign-in names. */
export function atgWhiteLabelHost(): string {
  return whiteLabelHost(process.env.ATG_WHITE_LABEL_BASE_URL);
}
