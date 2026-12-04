import "server-only";

import { getServerApiBase } from "@/lib/data/http/hc-server";
import { deriveSsrOrigin } from "@/lib/data/http/server-request-headers";
import { currentVisitorIpHeaders } from "@/lib/http/visitor-ip.server";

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
    {
      cache: "no-store",
    },
  );
  if (!res.ok) return null;
  const body = (await res.json()) as { data?: UnsubscribePreview };
  return body.data ?? null;
}

export type OneClickOutcome = "done" | "essential" | "invalid";

/** A mail app's one-click unsubscribe, passed on to the API (one implementation of the switch-off). */
export async function unsubscribeOneClick(token: string): Promise<OneClickOutcome> {
  try {
    const res = await fetch(
      `${getServerApiBase()}/email/unsubscribe?t=${encodeURIComponent(token)}&via=one_click`,
      {
        method: "POST",
        headers: { origin: await deriveSsrOrigin(), ...(await currentVisitorIpHeaders()) },
        cache: "no-store",
      },
    );
    if (res.ok) return "done";
    return res.status === 409 ? "essential" : "invalid";
  } catch {
    return "invalid";
  }
}
