/**
 * Drops the cached public sale reads so the home page shows a state change at once. This is the
 * web app's existing purge route (apps/web/src/app/api/revalidate), the same call the API makes
 * after a committed change, so no second server and no waiting out the 60s windows.
 */

/** Cache tags of the sale and lot reads the home page is built from (CATALOGUE_FETCH_POLICIES). */
export const HOME_CACHE_TAGS = ["catalogue-home", "catalogue-sales", "catalogue-lots"];

export async function purgeHomeCache({ baseUrl, secret, fetchImpl = fetch }) {
  if (!secret) throw new Error("WEB_REVALIDATE_SECRET is not set; the cache cannot be purged");
  const res = await fetchImpl(`${baseUrl}/api/revalidate`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-revalidate-secret": secret },
    body: JSON.stringify({ tags: HOME_CACHE_TAGS }),
  });
  if (res.status !== 204) throw new Error(`Cache purge was refused with HTTP ${res.status}`);
}
