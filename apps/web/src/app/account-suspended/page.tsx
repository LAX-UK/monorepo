import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { LogoutButton } from "@/components/layout/logout-button";
import { SuspendedNotice } from "@/components/marketing/suspended-notice";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { Button } from "@auction/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = metadataForPrivate(
  "Account suspended",
  "Your LAX Account is suspended.",
);

export default function AccountSuspendedPage() {
  return (
    <main id="main-content">
      <AuthLayout
        title="Account suspended"
        description="Bidding and some account actions are unavailable until your account is restored."
      >
        <div className="flex w-full flex-col gap-8">
          <SuspendedNotice />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Button asChild {...TASK_PRIMARY_BUTTON}>
              <Link href="/contact">Contact support</Link>
            </Button>
            <LogoutButton className="min-h-11 rounded-md border border-outline-variant/30 px-4 py-2 text-center font-label text-xs text-on-surface hover:bg-surface-container-high" />
          </div>
        </div>
      </AuthLayout>
    </main>
  );
}
