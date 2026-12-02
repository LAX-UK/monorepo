"use client";

import { startKycVerification } from "@/app/(client)/verify-identity/actions";
import { KycVerificationLauncher } from "@/components/kyc";
import { canStartKycVerification, kycInitialPhase } from "@/components/kyc/kyc-copy";
import {
  onboardingActions,
  onboardingTextButton,
} from "@/components/onboarding/buyer-onboarding-shell";
import { trackKycOnboarding } from "@/lib/analytics/events";
import type { KycStatusSummaryDto } from "@/lib/data/dto/dashboard-dtos";
import { normalizeKycReturnUrl } from "@/lib/kyc";
import {
  type IdentityOnboardingSource,
  identityOnboardingHref,
} from "@/lib/kyc/identity-onboarding";
import {
  resolveIdentitySkipLabel,
  resolveIdentityStartButtonLabel,
  resolveIdentityWaitingExitLabel,
} from "@/lib/kyc/identity-onboarding-presentation";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";

type Props = {
  summary: KycStatusSummaryDto | null;
  next: string;
  source: IdentityOnboardingSource;
};

export function IdentityStartActions({ summary, next, source }: Props) {
  const returnUrl = normalizeKycReturnUrl(
    `${identityOnboardingHref("verify", next, source)}&kyc=complete`,
  );
  const phase = kycInitialPhase(summary);
  const canStart = canStartKycVerification(summary, phase);
  const buttonLabel = resolveIdentityStartButtonLabel(source, summary);
  const skipLabel = resolveIdentitySkipLabel(source);

  if (!canStart) {
    return (
      <div className="flex w-full justify-end">
        <ButtonLink
          Link={Link}
          href={next}
          variant="primary"
          size="lg"
          className="w-full sm:w-auto"
        >
          {resolveIdentityWaitingExitLabel(source)}
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className={onboardingActions}>
      {skipLabel ? (
        <Link
          href={next}
          className={onboardingTextButton}
          onClick={() => trackKycOnboarding({ event: "kyc_onboarding_skip", step: "why", source })}
        >
          {skipLabel}
        </Link>
      ) : null}
      <KycVerificationLauncher
        returnUrl={returnUrl}
        kycSummary={summary}
        onStartSession={startKycVerification}
        buttonLabel={buttonLabel}
        buttonClassName="w-full sm:w-auto"
      />
    </div>
  );
}
