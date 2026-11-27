import {
  type AuctionsSignInParams,
  type AuctionsSignInStep,
  parseAuctionsSignInStep,
} from "@/lib/auth/auctions-sign-in";
import { browserApiBase, browserFetch } from "@/lib/data/http/hc-browser";
import type { AuctionsSignInDetailsInput } from "@auction/validators";

export type SaveAuctionsSignInDetailsResult =
  | { ok: true; next: AuctionsSignInStep }
  | { ok: false; message: string };

/** Saves the name and mobile, then asks again where LAX Auctions sign-in goes next. */
export async function saveAuctionsSignInDetails(
  details: AuctionsSignInDetailsInput,
  params: AuctionsSignInParams,
): Promise<SaveAuctionsSignInDetailsResult> {
  const base = browserApiBase();
  const saved = await browserFetch(`${base}/users/me/auctions-sign-in/details`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(details),
  }).catch(() => null);
  if (!saved?.ok) {
    return { ok: false, message: "We couldn't save your details. Try again." };
  }
  const res = await browserFetch(`${base}/users/me/auctions-sign-in`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  }).catch(() => null);
  if (!res) return { ok: false, message: "We couldn't continue to LAX Auctions. Try again." };
  return {
    ok: true,
    next: parseAuctionsSignInStep(res.status, await res.json().catch(() => null)),
  };
}
