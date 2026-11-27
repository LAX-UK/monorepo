import { browserApiBase, browserFetch } from "@/lib/data/http/hc-browser";
import type { AuctionsSignInDetailsInput } from "@auction/validators";

export type SaveAuctionsSignInDetailsResult =
  | { ok: true }
  /** The LAX session ended while the form was open: saving can't succeed until they sign in. */
  | { ok: false; reason: "signed_out" }
  | { ok: false; reason: "failed"; message: string };

/** Saves the name and mobile LAX Auctions needs to the Bid profile. */
export async function saveAuctionsSignInDetails(
  details: AuctionsSignInDetailsInput,
): Promise<SaveAuctionsSignInDetailsResult> {
  const res = await browserFetch(`${browserApiBase()}/users/me/auctions-sign-in/details`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  }).catch(() => null);
  if (res?.ok) return { ok: true };
  if (res?.status === 401) return { ok: false, reason: "signed_out" };
  return { ok: false, reason: "failed", message: "We couldn't save your details. Try again." };
}
