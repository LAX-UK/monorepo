"use client";

import { safeReturnTo } from "@/lib/safe-return-to";
import { staffSignInHref } from "@/lib/staff-layout-redirect";
import { ErrorState, StaffButton } from "@auction/staff-ui";
import * as Sentry from "@sentry/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";

export type RootErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/** The wording both crash pages share, so they read the same. */
export const ROOT_ERROR_COPY = {
  title: "LAX Admin could not load",
  description: "Try again in a moment. If it keeps happening, sign in again.",
  retry: "Try again",
  signIn: "Sign in again",
} as const;

/**
 * Reports the error once and returns the "Sign in again" href back to the same page, query
 * included (so list filters survive). The query is read after mount: an error page can be server
 * rendered, and reading it during render would not match on hydration.
 */
export function useRootErrorRecovery(error: RootErrorProps["error"]): { signInHref: string } {
  const pathname = usePathname();
  const [returnTo, setReturnTo] = useState(pathname);
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  useEffect(() => {
    setReturnTo(`${window.location.pathname}${window.location.search}`);
  }, []);
  return { signInHref: staffSignInHref({ action: "reauth", returnTo: safeReturnTo(returnTo) }) };
}

/**
 * The crash page for `app/error.tsx`: the staff layout threw, for example because the session
 * service is down. It reports the error, retries, and offers sign-in back to the same page.
 * (`app/global-error.tsx` replaces the root layout and draws the same page via `GlobalErrorShell`.)
 */
export function RootErrorPanel({ error, reset }: RootErrorProps) {
  const router = useRouter();
  const { signInHref } = useRootErrorRecovery(error);

  // The error came from a server render, so `reset()` alone re-renders the payload that already
  // holds it. Refetch from the server first, then clear the boundary in the same transition.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  return (
    <main id="main" className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-staff-lg border border-staff-line bg-staff-surface">
        <ErrorState
          headingLevel="h1"
          title={ROOT_ERROR_COPY.title}
          description={ROOT_ERROR_COPY.description}
          action={
            <>
              <StaffButton variant="primary" onClick={retry}>
                {ROOT_ERROR_COPY.retry}
              </StaffButton>
              {/* A route handler starts sign-in, so this is a full page load, not a Link. */}
              <StaffButton asChild variant="secondary">
                <a href={signInHref}>{ROOT_ERROR_COPY.signIn}</a>
              </StaffButton>
            </>
          }
        />
      </div>
    </main>
  );
}
