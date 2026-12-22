import {
  MARKETING_CONSENT_META_HEADER,
  MARKETING_META_CLICK_IDS_HEADER,
} from "@auction/http-headers";
import { marketingGranted } from "./consent/categories";
import type { ConsentSnapshot } from "./consent/cookie";

/** Longest `_fbp` / `_fbc` value sent; matches the click-id body the API accepts. */
export const META_CLICK_ID_MAX_LENGTH = 256;

/** Longest consent timestamp sent (an ISO 8601 string is about 24 characters). */
const CONSENT_TS_MAX_LENGTH = 40;

const CLICK_ID_CHARS = /^[A-Za-z0-9._-]+$/;
const CONSENT_TS_CHARS = /^[0-9TZ:.+-]+$/;

export type MetaClickIds = { fbp?: string | null | undefined; fbc?: string | null | undefined };

function clickIdValue(raw: string | null | undefined): string | undefined {
  const value = raw?.trim();
  if (!value || value.length > META_CLICK_ID_MAX_LENGTH || !CLICK_ID_CHARS.test(value)) {
    return undefined;
  }
  return value;
}

/**
 * The two extra headers that let the API carry a marketing choice to a later server event.
 * Both are sent only while the cookie grants Marketing (the shared {@link marketingGranted} rule,
 * so nothing is sent while Marketing is not offered). Values that are missing, too long or
 * outside the expected characters are left out rather than trimmed.
 */
export function metaConsentHeaders(
  snapshot: ConsentSnapshot | null | undefined,
  clickIds: MetaClickIds = {},
): Record<string, string> {
  if (!snapshot || !marketingGranted(snapshot)) return {};
  const out: Record<string, string> = {};
  if (snapshot.ts.length <= CONSENT_TS_MAX_LENGTH && CONSENT_TS_CHARS.test(snapshot.ts)) {
    out[MARKETING_CONSENT_META_HEADER] = JSON.stringify({
      v: snapshot.v,
      ts: snapshot.ts,
      offered: snapshot.marketingOffered === true,
    });
  }
  const fbp = clickIdValue(clickIds.fbp);
  const fbc = clickIdValue(clickIds.fbc);
  if (fbp || fbc) {
    out[MARKETING_META_CLICK_IDS_HEADER] = JSON.stringify({
      ...(fbp ? { fbp } : {}),
      ...(fbc ? { fbc } : {}),
    });
  }
  return out;
}
