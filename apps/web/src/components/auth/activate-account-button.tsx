"use client";

import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { buildMagicLinkVerifyUrl } from "@/lib/auth/magic-link-verify-url";
import { getSiteUrl } from "@/lib/site-url";
import { Button } from "@auction/ui/components/button";

export function ActivateAccountButton({ token }: { token: string }) {
  const href = buildMagicLinkVerifyUrl(token, getSiteUrl());

  return (
    <Button asChild {...TASK_PRIMARY_BUTTON}>
      <a href={href}>Continue</a>
    </Button>
  );
}
