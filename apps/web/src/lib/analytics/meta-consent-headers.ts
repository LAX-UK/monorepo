import {
  MARKETING_CONSENT_META_HEADER,
  MARKETING_META_CLICK_IDS_HEADER,
  META_CLICK_ID_MAX_LENGTH,
  META_CLICK_ID_PATTERN,
} from "@auction/http-headers";
import { marketingGranted } from "./consent/categories";
import type { ConsentSnapshot } from "./consent/cookie";

/** Longest consent timestamp sent (an ISO 8601 string is about 24 characters). */
const CONSENT_TS_MAX_LENGTH = 40;

const CONSENT_TS_CHARS = /^[0-9TZ:.+-]+$/;

export type MetaClickIds = { fbp?: string | null | undefined; fbc?: string | null | undefined };

function clickIdValue(raw: string | null | undefined): string | undefined {
  const value = raw?.trim();
  if (!value || value.length > META_CLICK_ID_MAX_LENGTH || !META_CLICK_ID_PATTERN.test(value)) {
    return undefined;
  }
  return value;
}

/**
 * The two extra headers that let the API carry a marketing choice to a later server event.
 * Both are sent only while the cookie grants Marketing (the shared {@link marketingGranted} rule,
 * so nothing is sent while Marketing is not offered). Click ids mean something only next to the
 * consent details, so when those cannot be sent neither header is. Values that are missing, too
 * long or not in the Meta click id format are left out rather than trimmed.
 */
export function metaConsentHeaders(
  snapshot: ConsentSnapshot | null | undefined,
  clickIds: MetaClickIds = {},
): Record<string, string> {
  if (!snapshot || !marketingGranted(snapshot)) return {};
  if (snapshot.ts.length > CONSENT_TS_MAX_LENGTH || !CONSENT_TS_CHARS.test(snapshot.ts)) return {};
  const out: Record<string, string> = {
    [MARKETING_CONSENT_META_HEADER]: JSON.stringify({
      v: snapshot.v,
      ts: snapshot.ts,
      offered: snapshot.marketingOffered === true,
    }),
  };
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
