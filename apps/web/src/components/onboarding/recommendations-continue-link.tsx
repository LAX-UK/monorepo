"use client";

import { trackRecommendationsContinue } from "@/components/onboarding/buyer-onboarding-analytics";
import type { BuyerOnboardingAnalyticsSource } from "@/lib/analytics/events";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";

type Props = {
  href: string;
  source: BuyerOnboardingAnalyticsSource;
};

export function RecommendationsContinueLink({ href, source }: Props) {
  return (
    <ButtonLink
      Link={Link}
      href={href}
      variant="primary"
      size="lg"
      className="w-full sm:w-auto"
      onClick={() => trackRecommendationsContinue(source)}
    >
      Continue
    </ButtonLink>
  );
}
