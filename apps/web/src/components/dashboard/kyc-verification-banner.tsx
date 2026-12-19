import { KYC_BANNER_DESCRIPTION, isKycAwaitingDecision } from "@/components/kyc";
import type { KycStatusSummaryDto } from "@/lib/data/dto/dashboard-dtos";
import { dashboardIdentityOnboardingHref } from "@/lib/kyc/identity-onboarding";
import { normalizeCurrencyCode } from "@/lib/money/currency";
import { Notice } from "@auction/ui/lax/notice";
import { formatMajorMoney } from "@auction/ui/lib/money";
import Link from "next/link";

type Props = {
  summary: KycStatusSummaryDto;
  proactive?: boolean;
  onboardingEnabled?: boolean;
};

/** An em dash when the amount is not a finite number, so the copy never reads "NaN". */
function amountOrDash(amount: number, currency: string): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "—";
  return formatMajorMoney(amount, { currency: normalizeCurrencyCode(currency) });
}

export function KycVerificationBanner({
  summary,
  proactive = false,
  onboardingEnabled: _onboardingEnabled = false,
}: Props) {
  if (!summary.requiresKyc && !proactive) return null;
  const awaitingDecision = isKycAwaitingDecision(summary);
  const href = dashboardIdentityOnboardingHref();
  const exposure = amountOrDash(summary.pendingExposure.total, summary.pendingExposure.currency);
  const threshold = amountOrDash(summary.thresholdAmount, summary.thresholdCurrency);
  return (
    <Notice
      data-testid="kyc-banner"
      title={
        awaitingDecision
          ? "Identity verification in review"
          : proactive
            ? "Verify now for uninterrupted bidding"
            : "Identity verification required"
      }
    >
      <div className="text-pretty">
        {awaitingDecision ? (
          <>We're reviewing your identity check. You can come back here to see your status.</>
        ) : proactive ? (
          <>
            Secure verification usually takes about two minutes. Complete it now, or return when you
            are ready.
          </>
        ) : (
          <>
            Your outstanding bids and commitments ({exposure}) meet our verification threshold (
            {threshold}). {KYC_BANNER_DESCRIPTION}
          </>
        )}
        <span className="mt-2 block">
          <Link className="font-medium underline underline-offset-2" href={href}>
            {awaitingDecision
              ? "View verification status"
              : proactive
                ? "Start identity setup"
                : "Verify identity"}
          </Link>
        </span>
      </div>
    </Notice>
  );
}
