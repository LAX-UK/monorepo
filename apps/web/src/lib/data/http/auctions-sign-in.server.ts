import "server-only";

import {
  type AuctionsSignInParams,
  type AuctionsSignInStep,
  parseAuctionsSignInStep,
} from "@/lib/auth/auctions-sign-in";
import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";

/** Asks the API where LAX Auctions sign-in goes next for the signed-in bidder. */
export async function startAuctionsSignIn(
  params: AuctionsSignInParams,
): Promise<AuctionsSignInStep> {
  try {
    const res = await authedServerFetch("/users/me/auctions-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      cache: "no-store",
    });
    return parseAuctionsSignInStep(res.status, await res.json().catch(() => null));
  } catch {
    return { status: "error" };
  }
}
