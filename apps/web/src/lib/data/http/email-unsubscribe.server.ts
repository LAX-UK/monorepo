import "server-only";

import { getServerApiBase } from "@/lib/data/http/hc-server";
import { publicApiHeaders } from "@/lib/data/http/public-api-headers.server";
import { type OneClickOutcome, oneClickOutcomeOf } from "@/lib/http/one-click-unsubscribe-route";

export type UnsubscribePreview = {
  scope: "global" | "type";
  notificationType: string | null;
  email: string;
  /** An essential service email (outbid, won): it cannot be switched off from the email. */
  essential?: boolean;
};

export async function getUnsubscribePreview(token: string): Promise<UnsubscribePreview | null> {
  const res = await fetch(
    `${getServerApiBase()}/email/unsubscribe/preview?t=${encodeURIComponent(token)}`,
    { headers: await publicApiHeaders(), cache: "no-store" },
  );
  if (!res.ok) return null;
  const body = (await res.json()) as { data?: UnsubscribePreview };
  return body.data ?? null;
}

/** A mail app's one-click unsubscribe, passed on to the API (one implementation of the switch-off). */
export async function unsubscribeOneClick(token: string): Promise<OneClickOutcome> {
  try {
    const res = await fetch(
      `${getServerApiBase()}/email/unsubscribe?t=${encodeURIComponent(token)}&via=one_click`,
      { method: "POST", headers: await publicApiHeaders(), cache: "no-store" },
    );
    const outcome = oneClickOutcomeOf(res);
    if (outcome === "unavailable") {
      console.warn("[unsubscribe] one-click could not be applied", { status: res.status });
    }
    return outcome;
  } catch (err) {
    console.warn("[unsubscribe] one-click could not reach the API", {
      err: err instanceof Error ? err.message : String(err),
    });
    return "unavailable";
  }
}
