import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
import { AuctionsSignInNotice } from "@/components/auth/auctions-sign-in-notice";
import { AuthLayout } from "@/components/auth/auth-layout";
import {
  auctionsAuthoriseUrl,
  auctionsSignInPath,
  auctionsSignInProfile,
  canSignInToAuctions,
  readAuctionsSignInParams,
  suggestedNames,
} from "@/lib/auth/auctions-sign-in";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { resolveAuctionsSignInIdentity } from "@auction/validators";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Sign in to LAX Auctions",
  "Use your LAX account to bid on LAX Auctions.",
);

const CONTACT = { href: "/contact", label: "Contact us" };
const HOME = { href: "/", label: "Go to LAX" };

/**
 * Where LAX Auctions sign-in lands on lax.bid: after LAX sign-in it hands straight back to the
 * auth service; when details are missing it asks for them first.
 */
export default async function AuctionsSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const backToAuctionsHref = atgWhiteLabelUrl().href;
  const params = readAuctionsSignInParams(await searchParams);
  if (!params) {
    return (
      <AuctionsSignInNotice
        title="This sign-in link has expired or isn't valid"
        description="Go back to LAX Auctions and choose Sign in again."
        backToAuctionsHref={backToAuctionsHref}
      />
    );
  }

  const user = await requireAuthenticatedUser({
    shell: "any",
    loginNext: auctionsSignInPath(params),
  });

  if (!canSignInToAuctions(user)) {
    return (
      <AuctionsSignInNotice
        backToAuctionsHref={backToAuctionsHref}
        description="Staff accounts can't sign in to LAX Auctions. Use a personal client account to bid."
        action={HOME}
      />
    );
  }

  if (user.deletionRequestedAt) {
    return (
      <AuctionsSignInNotice
        backToAuctionsHref={backToAuctionsHref}
        description="Your account is being deleted, so it can't be used on LAX Auctions. If you didn't ask for this, contact us."
        action={CONTACT}
      />
    );
  }

  const resolved = resolveAuctionsSignInIdentity(auctionsSignInProfile(user));
  if (resolved.ok) redirect(auctionsAuthoriseUrl(params));

  if (resolved.emailUnusable) {
    return (
      <AuctionsSignInNotice
        backToAuctionsHref={backToAuctionsHref}
        description="LAX Auctions accepts email addresses of up to 50 characters, and yours is longer. Contact us and we'll help you bid."
        action={CONTACT}
      />
    );
  }

  const names = suggestedNames(user);
  return (
    <main id="main-content">
      <AuthLayout
        chrome="task"
        title="Complete your details"
        description="Add your name and mobile number to bid on LAX Auctions. We'll save them to your LAX account."
      >
        <AuctionsSignInDetailsForm
          continueUrl={auctionsAuthoriseUrl(params)}
          defaultValues={{
            firstName: names.firstName,
            lastName: names.lastName,
            phone: {
              country: user.mobileCountry ?? "GB",
              number: user.mobile ?? user.phoneNumber ?? "",
            },
          }}
        />
      </AuthLayout>
    </main>
  );
}
