import { apiBaseUrl } from "@/lib/auth/api-base";
import type { ActionResult } from "@/lib/forms/form-result";

export async function confirmUnsubscribe(token: string): Promise<ActionResult<void>> {
  const res = await fetch(`${apiBaseUrl()}/email/unsubscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ t: token }),
  });
  // The link belongs to an essential email (outbid, won), which stays on.
  if (res.status === 409) {
    return {
      ok: false,
      error:
        "This is an essential service email, so it stays on. You can change your other email preferences in Settings.",
    };
  }
  if (!res.ok) return { ok: false, error: "We could not update your email preferences." };
  return { ok: true };
}
