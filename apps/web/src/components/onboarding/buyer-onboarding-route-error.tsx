"use client";

import { useReportRouteError } from "@/lib/observability/use-report-route-error";
import { Button } from "@auction/ui/lax/button";
import Link from "next/link";

type BuyerOnboardingRouteErrorProps = {
  title: string;
  detail: string;
  reset: () => void;
  error?: Error & { digest?: string };
};

export function BuyerOnboardingRouteError({
  title,
  detail,
  reset,
  error,
}: BuyerOnboardingRouteErrorProps) {
  useReportRouteError(error);
  return (
    <section className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-headline text-2xl font-semibold text-on-surface">{title}</h1>
      <p className="font-body text-sm leading-6 text-on-surface-variant">{detail}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button type="button" variant="primary" size="lg" onClick={reset}>
          Try again
        </Button>
        <Button asChild variant="secondary" size="lg">
          <Link href="/home">Go to My bids</Link>
        </Button>
      </div>
    </section>
  );
}
