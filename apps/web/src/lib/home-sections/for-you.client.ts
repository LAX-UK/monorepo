import type { ForYouRow } from "@/lib/home-sections/for-you";

export const FOR_YOU_ENDPOINT = "/api/me/for-you";

/** The signed-in buyer's row, or `null` when there is none. Throws when the read failed (rate limit, signed out, down). */
export async function fetchForYouRow(signal: AbortSignal): Promise<ForYouRow | null> {
  const res = await fetch(FOR_YOU_ENDPOINT, { signal });
  if (!res.ok) throw new Error(`for_you:${res.status}`);
  const body = (await res.json()) as { data: ForYouRow | null };
  return body.data;
}
