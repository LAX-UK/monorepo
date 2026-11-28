import { ATG_DEFAULT_WHITE_LABEL_URL } from "@auction/validators";

/** Where bidding on ATG-run sales takes place. Configurable per environment. */
export function atgWhiteLabelUrl(): URL {
  const configured = process.env.ATG_WHITE_LABEL_BASE_URL?.trim();
  try {
    return new URL(configured || ATG_DEFAULT_WHITE_LABEL_URL);
  } catch {
    return new URL(ATG_DEFAULT_WHITE_LABEL_URL);
  }
}
