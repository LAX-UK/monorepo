"use client";

import { MarketingQueryToast } from "@/components/marketing/marketing-query-toast";
import { buildHostedLoginStartHref } from "@/lib/auth/hosted-login-start-href";
import { ButtonLink } from "@auction/ui/lax/button-link";

export function AuthRequiredToast() {
  return (
    <MarketingQueryToast param="auth" whenValue="required" durationMs={8000}>
      <p className="mb-3 font-body text-sm">Sign in to open your account and place bids.</p>
      <ButtonLink href={buildHostedLoginStartHref({ next: "/home" })} variant="primary" size="sm">
        Sign in
      </ButtonLink>
    </MarketingQueryToast>
  );
}
