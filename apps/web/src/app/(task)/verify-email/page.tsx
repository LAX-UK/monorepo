import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { VerifyEmailSuccessRedirect } from "@/components/auth/verify-email-success-redirect";
import { VerifyPendingActions } from "@/components/auth/verify-pending-actions";
import {
  describePostVerifyNextStep,
  resolvePostVerifyDestination,
} from "@/lib/auth/post-verify-destination";
import { pendingInvitationAfterVerify } from "@/lib/auth/post-verify-invite.server";
import { LAX_PRODUCT_NAMES } from "@/lib/brand";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { isFullBuyerOnboardingEnabled } from "@/lib/kyc/full-buyer-onboarding-rollout.server";
import { isIdentityOnboardingEnabled } from "@/lib/kyc/identity-onboarding-rollout.server";
import { resolveOrgModuleEnabledFromRequest } from "@/lib/legal-entity/org-module-host.server";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import {
  type UserRole,
  canAccessStaffAdminShell,
  staffRoleDefaultDestination,
} from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Verify email",
  "Confirm your lax account email address.",
);

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    email?: string;
    next?: string;
    persona?: string;
    invite?: string;
  }>;
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";
  const email = typeof sp.email === "string" ? sp.email : "";
  const queryNext = typeof sp.next === "string" ? sp.next : null;
  const queryPersona = typeof sp.persona === "string" ? sp.persona : null;

  const queryInvite = typeof sp.invite === "string" && sp.invite.length > 0 ? sp.invite : null;

  const orgModuleEnabled = await resolveOrgModuleEnabledFromRequest();
  const identityOnboardingEnabled = isIdentityOnboardingEnabled();
  const fullBuyerOnboardingEnabled = isFullBuyerOnboardingEnabled();
  const sessionUser = await getServerSessionUser();

  // Invited staff land straight in the admin shell instead of bouncing
  // through the client dashboard redirect.
  const destination =
    sessionUser && canAccessStaffAdminShell(sessionUser.role as UserRole)
      ? {
          href: staffRoleDefaultDestination(sessionUser.role as UserRole, sessionUser.staffRoles),
          label: "Continue to admin",
        }
      : resolvePostVerifyDestination({
          requestedNext: queryNext,
          queryPersona,
          sessionPersona: sessionUser?.signupPersona ?? null,
          orgModuleEnabled,
          identityOnboardingEnabled,
          fullBuyerOnboardingEnabled,
          ...(sessionUser?.categoryInterestsOnboardingCompletedAt !== undefined
            ? {
                categoryInterestsOnboardingCompletedAt:
                  sessionUser.categoryInterestsOnboardingCompletedAt,
              }
            : {}),
          ...(sessionUser?.kycStatus !== undefined ? { kycStatus: sessionUser.kycStatus } : {}),
        });

  const resendEmail = email || sessionUser?.email || "";

  if (error) {
    return (
      <main id={MAIN_ID} tabIndex={-1}>
        <AuthLayout
          chrome="task"
          title="Verification link expired"
          description="Send yourself a fresh verification link to finish securing your account."
        >
          <div className="flex flex-col gap-6">
            <Notice
              tone="danger"
              alert
              title="This verification link is no longer valid. Send a new link and try again."
            />
            {resendEmail ? (
              <VerifyPendingActions
                email={resendEmail}
                {...(queryNext ? { next: queryNext } : {})}
              />
            ) : (
              <ButtonLink href="/login" Link={Link} {...TASK_PRIMARY_BUTTON}>
                Return to sign in
              </ButtonLink>
            )}
          </div>
        </AuthLayout>
      </main>
    );
  }

  const verified = sessionUser?.emailVerified === true;

  if (!verified) {
    return (
      <main id={MAIN_ID} tabIndex={-1}>
        <AuthLayout
          chrome="task"
          title="Verify your email"
          description="Open the verification link we sent to your inbox to finish setting up your account."
        >
          <div className="flex flex-col gap-6">
            {resendEmail ? (
              <VerifyPendingActions
                email={resendEmail}
                {...(queryNext ? { next: queryNext } : {})}
              />
            ) : (
              <ButtonLink href="/login" Link={Link} {...TASK_PRIMARY_BUTTON}>
                Return to sign in
              </ButtonLink>
            )}
          </div>
        </AuthLayout>
      </main>
    );
  }

  // An invited person goes on to the invitation itself; it is accepted only from that page.
  if (sessionUser?.id && orgModuleEnabled) {
    const invitation = await pendingInvitationAfterVerify(queryInvite);
    if (invitation) redirect(invitation);
  }

  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <AuthLayout
        chrome="task"
        title="Email verified"
        description={describePostVerifyNextStep(destination.href)}
      >
        <div className="flex flex-col gap-6">
          <p className="rounded-sm border border-primary/30 bg-primary-container/15 px-4 py-3 font-footer-links text-sm text-on-surface dark:border-outline-variant dark:bg-surface-container">
            Email verified — your {LAX_PRODUCT_NAMES.account} is secured.
          </p>
          <VerifyEmailSuccessRedirect href={destination.href} />
          <ButtonLink href={destination.href} Link={Link} prefetch {...TASK_PRIMARY_BUTTON}>
            {destination.label}
          </ButtonLink>
        </div>
      </AuthLayout>
    </main>
  );
}
