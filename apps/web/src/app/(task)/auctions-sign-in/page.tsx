import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import {
  auctionsSignInPath,
  readAuctionsSignInParams,
  suggestedNames,
} from "@/lib/auth/auctions-sign-in";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import { startAuctionsSignIn } from "@/lib/data/http/auctions-sign-in.server";
import { resolvePhoneDefaultCountry } from "@/lib/phone/resolve-phone-default-country";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { Button } from "@auction/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Sign in to LAX Auctions",
  "Use your LAX account to bid on LAX Auctions.",
);

const TITLE = "Sign in to LAX Auctions";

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

const CONTACT = { href: "/contact", label: "Contact us" };

/**
 * Where the auth service sends LAX Auctions sign-in. Bid checks the request and signs the token,
 * or asks for the name and mobile it is missing first.
 */
export default async function AuctionsSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = readAuctionsSignInParams(await searchParams);
  if (!params) {
    return (
      <Notice
        description="This sign-in link is incomplete. Go back to LAX Auctions and choose sign in again."
        action={{ href: "/", label: "Go to LAX" }}
      />
    );
  }

  const user = await requireAuthenticatedUser({
    shell: "client",
    loginNext: auctionsSignInPath(params),
  });
  const step = await startAuctionsSignIn(params);

  switch (step.status) {
    case "ready":
      redirect(step.location);
      break;
    case "off":
      notFound();
      break;
    case "invalid":
      return (
        <Notice
          description="This sign-in link isn't valid. Go back to LAX Auctions and choose sign in again."
          action={{ href: "/", label: "Go to LAX" }}
        />
      );
    case "unavailable":
      if (step.reason === "suspended") redirect("/account-suspended");
      if (step.reason === "email_unverified") {
        redirect(
          `/register/verify-pending?${new URLSearchParams({ email: user.email, next: auctionsSignInPath(params) }).toString()}`,
        );
      }
      return (
        <Notice
          description="Your account is being deleted, so it can't be used on LAX Auctions. If you didn't ask for this, contact us."
          action={CONTACT}
        />
      );
    case "error":
      return (
        <Notice
          description="We couldn't reach LAX Auctions sign-in just now. Go back to LAX Auctions and try again in a moment."
          action={{ href: "/", label: "Go to LAX" }}
        />
      );
    case "details_required":
      break;
  }

  if (step.status === "details_required" && step.emailUnusable) {
    return (
      <Notice
        description="LAX Auctions accepts email addresses of up to 50 characters, and yours is longer. Contact us and we'll help you bid."
        action={CONTACT}
      />
    );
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
          params={params}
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
