"use client";

import { safeReturnTo } from "@/lib/safe-return-to";
import { staffSignInHref } from "@/lib/staff-layout-redirect";
import { ErrorState, StaffButton } from "@auction/staff-ui";
import * as Sentry from "@sentry/nextjs";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export type RootErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/**
 * The app-wide crash page, shared by `app/error.tsx` (the staff layout threw, for example because
 * the session service is down) and `app/global-error.tsx` (the root layout threw), so both read
 * and look the same. It reports the error, retries, and offers sign-in back to the same page.
 */
export function RootErrorPanel({ error, reset }: RootErrorProps) {
  const pathname = usePathname();
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main id="main" className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-staff-lg border border-staff-line bg-staff-surface">
        <ErrorState
          headingLevel="h1"
          title="LAX Admin could not load"
          description="Try again in a moment. If it keeps happening, sign in again."
          action={
            <>
              <StaffButton variant="primary" onClick={() => reset()}>
                Try again
              </StaffButton>
              {/* A route handler starts sign-in, so this is a full page load, not a Link. */}
              <StaffButton asChild variant="secondary">
                <a href={staffSignInHref({ action: "reauth", returnTo: safeReturnTo(pathname) })}>
                  Sign in again
                </a>
              </StaffButton>
            </>
          }
        />
      </div>
    </main>
  );
}
