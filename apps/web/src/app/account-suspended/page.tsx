import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { BidClientLockup } from "@/components/layout/bid-client-lockup";
import { LogoutButton } from "@/components/layout/logout-button";
import { SuspendedNotice } from "@/components/marketing/suspended-notice";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { SUSPENSION_EFFECT_SENTENCE } from "@auction/branding";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { MAIN_ID } from "@auction/ui/lax/main-id";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = metadataForPrivate(
  "Account suspended",
  "Your lax account is suspended.",
);

export default function AccountSuspendedPage() {
  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <AuthLayout
        lockup={<BidClientLockup />}
        title="Account suspended"
        description={SUSPENSION_EFFECT_SENTENCE}
      >
        <div className="flex w-full flex-col gap-8">
          <SuspendedNotice />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <ButtonLink href="/contact" Link={Link} {...TASK_PRIMARY_BUTTON}>
              Contact support
            </ButtonLink>
            <LogoutButton className="min-h-11 rounded-md border border-outline-variant/30 px-4 py-2 text-center font-label text-xs text-on-surface hover:bg-surface-container-high" />
          </div>
        </div>
      </AuthLayout>
    </main>
  );
}
