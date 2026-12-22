import { normalizeUserRole } from "@auction/types";
import type { Context } from "hono";
import type { MarketingConsentRequest } from "../services/interfaces/marketing-consent-recorder.js";

/**
 * The consent the request carried, with whether it is the person's own request. Only a client
 * account's own request counts; staff acting on a client's behalf never write a record.
 */
export function marketingConsentRequestFromHono(c: Context): MarketingConsentRequest {
  const get = (key: string) => (c.get as (k: string) => unknown)(key);
  const role = normalizeUserRole(get("userRole") as string | undefined);
  return {
    ownRequest: role === "client",
    marketingGranted: get("marketingConsentMarketing") === true,
    meta: get("marketingConsentMeta") as MarketingConsentRequest["meta"],
    clickIds: get("marketingMetaClickIds") as MarketingConsentRequest["clickIds"],
  };
}
