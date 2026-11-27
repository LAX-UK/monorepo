import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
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
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { Button } from "@auction/ui/components/button";
import { resolveAuctionsSignInIdentity } from "@auction/validators";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Sign in to LAX Auctions",
  "Use your LAX account to bid on LAX Auctions.",
);

const TITLE = "Sign in to LAX Auctions";

function Notice({
  description,
  action,
}: { description: string; action: { href: string; label: string } }) {
  return (
    <main id="main-content">
      <AuthLayout chrome="task" title={TITLE} description={description}>
        <Button asChild variant="cta" size="xl" className="w-full font-headline shadow-none">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      </AuthLayout>
    </main>
  );
}

/**
 * Where LAX Auctions sign-in lands on lax.bid: after LAX sign-in it hands straight back to the
 * auth service; when details are missing it asks for them first.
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
    shell: "any",
    loginNext: auctionsSignInPath(params),
  });

  if (!canSignInToAuctions(user)) {
    return (
      <Notice
        description="Staff accounts can't sign in to LAX Auctions. Use a personal client account to bid."
        action={{ href: "/", label: "Go to LAX" }}
      />
    );
  }

  if (user.deletionRequestedAt) {
    return (
      <Notice
        description="Your account is being deleted, so it can't be used on LAX Auctions. If you didn't ask for this, contact us."
        action={{ href: "/contact", label: "Contact us" }}
      />
    );
  }

  const resolved = resolveAuctionsSignInIdentity(auctionsSignInProfile(user));
  if (resolved.ok) redirect(auctionsAuthoriseUrl(params));

  if (resolved.emailUnusable) {
    return (
      <Notice
        description="LAX Auctions accepts email addresses of up to 50 characters, and yours is longer. Contact us and we'll help you bid."
        action={{ href: "/contact", label: "Contact us" }}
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
