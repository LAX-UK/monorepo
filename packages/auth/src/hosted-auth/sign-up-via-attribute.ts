import type { HostedAuthView } from "./view.js";

/**
 * The root attribute that tells the browser script a new account made on this page comes from LAX
 * Auctions. It is present only for the trusted `auctions` context (Bid's own resumable request);
 * on every other page nothing is added, so ordinary sign-ups carry no marker.
 */
export function signUpViaAttribute(view: HostedAuthView): string {
  return view.flow.context === "auctions" ? ' data-sign-up-via="lax_auctions"' : "";
}
