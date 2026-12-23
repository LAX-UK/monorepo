import { AuctionsSignInNotice } from "@/components/auth/auctions-sign-in-notice";
import { resolveAuctionsReturnTarget } from "@/lib/auth/auctions-return-target";
import { auctionsLogoutUrl, readAuctionsLogoutReturnUrl } from "@/lib/auth/auctions-sign-in";
import { resolveNoticeAction } from "@/lib/auth/auctions-sign-in-notices";
import { auctionsSignInIssuer } from "@/lib/auth/auctions-sign-in.server";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "We couldn't sign you out",
  "Signing out of LAX Auctions didn't finish.",
);

/**
 * Where the issuer sends a LAX Auctions sign-out that failed. "Try again" repeats the same
 * sign-out through the issuer, which checks the return address again.
 */
export default async function AuctionsSignOutFailedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const site = atgWhiteLabelUrl();
  const returnUrl = readAuctionsLogoutReturnUrl(await searchParams);
  if (!returnUrl)
    return <AuctionsSignInNotice kind="invalid_link" backToAuctionsHref={site.href} />;
  return (
    <AuctionsSignInNotice
      kind="sign_out_failed"
      backToAuctionsHref={resolveAuctionsReturnTarget(returnUrl, site)}
      action={resolveNoticeAction("sign_out_failed", {
        try_again: auctionsLogoutUrl(auctionsSignInIssuer(), returnUrl),
      })}
    />
  );
}
