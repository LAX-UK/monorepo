import { marketingConsentHeaderValues } from "@/lib/analytics/consent-headers";
import { browserApiBase, browserFetch } from "@/lib/data/http/hc-browser";

/** A failed revoke call; `status` is the HTTP status the API answered with. */
export class MarketingConsentRecordsError extends Error {
  constructor(readonly status: number) {
    super(`marketing_consent_records_http_${status}`);
  }
}

/**
 * DELETE /marketing/consent-records: the signed-in person turned Marketing off. `chosenAt` is when
 * the cookie's choice was made; the API revokes only records chosen before it, so a newer "yes"
 * made in another browser is kept.
 */
export async function deleteMarketingConsentRecords(chosenAt: string): Promise<void> {
  const url = `${browserApiBase()}/marketing/consent-records?chosenAt=${encodeURIComponent(chosenAt)}`;
  const response = await browserFetch(url, {
    method: "DELETE",
    headers: marketingConsentHeaderValues(),
  });
  if (!response.ok) throw new MarketingConsentRecordsError(response.status);
}
