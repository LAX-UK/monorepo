import { browserApiBase, browserFetch } from "@/lib/data/http/hc-browser";
import type { AuctionsSignInDetailsInput } from "@auction/validators";

/** Saves the name and mobile LAX Auctions needs to the Bid profile. */
export async function saveAuctionsSignInDetails(
  details: AuctionsSignInDetailsInput,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await browserFetch(`${browserApiBase()}/users/me/auctions-sign-in/details`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  }).catch(() => null);
  return res?.ok
    ? { ok: true }
    : { ok: false, message: "We couldn't save your details. Try again." };
}
