"use server";

import { type SendNowPreview, sendNowPreviewSchema } from "@/lib/admin/finance/payout-send-now";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";

/**
 * Whether one payout can be sent now, and where its money would go. Called from the payout panel;
 * the API checks the person may read payouts. `null` when the answer could not be had.
 */
export async function loadPayoutSendNow(payoutId: string): Promise<SendNowPreview | null> {
  try {
    const res = await authedServerFetch(`/admin/payouts/${encodeURIComponent(payoutId)}/send-now`);
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: unknown };
    const parsed = sendNowPreviewSchema.safeParse(body.data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
