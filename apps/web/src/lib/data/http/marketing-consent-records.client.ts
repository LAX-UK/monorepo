import { marketingConsentHeaderValues } from "@/lib/analytics/consent-headers";
import { browserApiBase, browserFetch } from "@/lib/data/http/hc-browser";

/** DELETE /marketing/consent-records: the signed-in person turned Marketing off. */
export async function deleteMarketingConsentRecords(): Promise<void> {
  const response = await browserFetch(`${browserApiBase()}/marketing/consent-records`, {
    method: "DELETE",
    headers: marketingConsentHeaderValues(),
  });
  if (!response.ok) {
    throw new Error(`marketing_consent_records_http_${response.status}`);
  }
}
