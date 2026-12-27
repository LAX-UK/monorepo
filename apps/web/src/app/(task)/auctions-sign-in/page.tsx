import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
import { AuctionsSignInNotice } from "@/components/auth/auctions-sign-in-notice";
import { AuthLayout } from "@/components/auth/auth-layout";
import { resolveAuctionsReturnTarget } from "@/lib/auth/auctions-return-target";
import {
  auctionsAuthoriseUrl,
  auctionsSignInPath,
  decideAuctionsSignInView,
  freshIssuerSignInPath,
  readAuctionsSignInParams,
  readAuctionsSignInReason,
  suggestedNames,
} from "@/lib/auth/auctions-sign-in";
import { resolveNoticeAction } from "@/lib/auth/auctions-sign-in-notices";
import { auctionsSignInIssuer } from "@/lib/auth/auctions-sign-in.server";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { resolvePhoneDefaultCountry } from "@/lib/phone/resolve-phone-default-country";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Sign in to LAX Auctions",
  "Use your lax account to bid on LAX Auctions.",
);

/**
 * Where the issuer sends LAX Auctions sign-in on lax.bid. It signs the person in to Bid, asks for
 * a missing name or mobile, or explains why it can't continue; then it hands back to the issuer.
 */
export default async function AuctionsSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const site = atgWhiteLabelUrl();
  const search = await searchParams;
  const params = readAuctionsSignInParams(search);
  if (!params) {
    // A link we can't read says nothing about where the person was, so it goes to the home page.
    return <AuctionsSignInNotice kind="invalid_link" backToAuctionsHref={site.href} />;
  }
  const backToAuctionsHref = resolveAuctionsReturnTarget(params.returnUrl, site);

  const returnPath = auctionsSignInPath(params);
  const user = await requireAuthenticatedUser({
    shell: "client",
    loginNext: returnPath,
    // Staff get the page that explains why, not their admin area.
    staffStay: true,
  });
  const continueUrl = auctionsAuthoriseUrl(auctionsSignInIssuer(), params);
  const view = decideAuctionsSignInView(user, readAuctionsSignInReason(search));

  switch (view.kind) {
    case "continue":
      redirect(continueUrl);
      break;
    case "fresh_sign_in":
      // The issuer has no sign-in for this browser, or needs two-step verification: only a
      // fresh issuer sign-in fixes that, and it comes back here without a reason.
      redirect(freshIssuerSignInPath(params));
      break;
    case "notice":
      return (
        <AuctionsSignInNotice
          kind={view.notice}
          backToAuctionsHref={backToAuctionsHref}
          action={resolveNoticeAction(view.notice, {
            contact: "/contact",
            use_another_account: freshIssuerSignInPath(params),
            try_again: continueUrl,
          })}
        />
      );
    case "confirm_email":
      redirect(
        `/register/verify-pending?${new URLSearchParams({ email: user.email, next: returnPath }).toString()}`,
      );
      break;
    case "details":
      break;
  }

  const names = suggestedNames(user);
  const defaultCountry = user.mobileCountry ?? (await resolvePhoneDefaultCountry(null));
  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <AuthLayout
        chrome="task"
        title="Complete your details"
        description="Add your name and mobile number to bid on LAX Auctions. We'll save them to your lax account."
      >
        <AuctionsSignInDetailsForm
          continueUrl={continueUrl}
          signInAgainHref={freshIssuerSignInPath(params)}
          defaultValues={{
            firstName: names.firstName,
            lastName: names.lastName,
            phone: { country: defaultCountry, number: user.mobile ?? user.phoneNumber ?? "" },
          }}
        />
      </AuthLayout>
    </main>
  );
}
