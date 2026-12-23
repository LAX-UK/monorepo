import { resolveWhiteLabelUrl } from "@auction/validators";

/** Where bidding on ATG-run sales takes place. Configurable per environment. */
export function atgWhiteLabelUrl(): URL {
  return resolveWhiteLabelUrl(process.env.ATG_WHITE_LABEL_BASE_URL);
}
