import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import {
  auctionsAuthoriseUrl,
  auctionsSignInPath,
  decideAuctionsSignInView,
  freshIssuerSignInPath,
  readAuctionsSignInParams,
  readAuctionsSignInReason,
  suggestedNames,
} from "@/lib/auth/auctions-sign-in";
import { auctionsSignInIssuer } from "@/lib/auth/auctions-sign-in.server";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import { resolvePhoneDefaultCountry } from "@/lib/phone/resolve-phone-default-country";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { Button } from "@auction/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Sign in to LAX Auctions",
  "Use your LAX account to bid on LAX Auctions.",
);

const TITLE = "Sign in to LAX Auctions";
const CONTACT = { href: "/contact", label: "Contact us" };
const HOME = { href: "/", label: "Go to LAX" };

function Notice({
  description,
  action,
}: {
  description: string;
  action: { href: string; label: string };
}) {
  return (
    <main id="main-content">
      <AuthLayout chrome="task" title={TITLE} description={description}>
        <Button asChild {...TASK_PRIMARY_BUTTON}>
          <Link href={action.href}>{action.label}</Link>
        </Button>
      </AuthLayout>
    </main>
  );
}

/**
 * Where the issuer sends LAX Auctions sign-in on lax.bid. It signs the person in to Bid, asks for
 * a missing name or mobile, or explains why it can't continue; then it hands back to the issuer.
 */
export default async function AuctionsSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = await searchParams;
  const params = readAuctionsSignInParams(search);
  if (!params) {
    return (
      <Notice
        description="This sign-in link is incomplete. Go back to LAX Auctions and choose sign in again."
        action={HOME}
      />
    );
  }

  const returnPath = auctionsSignInPath(params);
  const user = await requireAuthenticatedUser({ shell: "client", loginNext: returnPath });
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
    case "staff":
      return (
        <Notice
          description="Staff accounts can't be used to bid on LAX Auctions. Use a personal LAX account instead."
          action={HOME}
        />
      );
    case "confirm_email":
      redirect(
        `/register/verify-pending?${new URLSearchParams({ email: user.email, next: returnPath }).toString()}`,
      );
      break;
    case "unavailable":
      return (
        <Notice
          description="This account can't be used on LAX Auctions right now. If you didn't expect this, contact us."
          action={CONTACT}
        />
      );
    case "email_unusable":
      return (
        <Notice
          description="LAX Auctions accepts email addresses of up to 50 characters, and yours is longer. Contact us and we'll help you bid."
          action={CONTACT}
        />
      );
    case "details":
      break;
  }

  const names = suggestedNames(user);
  const defaultCountry = user.mobileCountry ?? (await resolvePhoneDefaultCountry(null));
  return (
    <main id="main-content">
      <AuthLayout
        chrome="task"
        title="Complete your details"
        description="Add your name and mobile number to bid on LAX Auctions. We'll save them to your LAX account."
      >
        <AuctionsSignInDetailsForm
          continueUrl={continueUrl}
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
