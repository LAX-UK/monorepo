"use client";

import { AppRouteError } from "@/components/app/app-route-error";

type BuyerOnboardingRouteErrorProps = {
  title: string;
  detail: string;
  reset: () => void;
  error: Error & { digest?: string };
};

export function BuyerOnboardingRouteError({
  title,
  detail,
  reset,
  error,
}: BuyerOnboardingRouteErrorProps) {
  return (
    <AppRouteError
      error={error}
      reset={reset}
      title={title}
      description={detail}
      homeHref="/home"
      homeLabel="Go to My bids"
    />
  );
}
