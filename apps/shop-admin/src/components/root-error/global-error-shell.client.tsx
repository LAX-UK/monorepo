"use client";

import {
  ROOT_ERROR_COPY,
  type RootErrorProps,
  useRootErrorRecovery,
} from "@/components/root-error/root-error-panel.client";
import { ErrorState } from "@auction/staff-ui";
import { Button } from "@auction/ui/components/button";

/**
 * Branded fallback when the root layout fails (no app chrome). It draws the same panel as
 * `app/error.tsx`, built from the shared kit (`ErrorState` and the `@auction/ui` Button), the same
 * pattern as Bid web's `GlobalErrorShell`. `app/global-error.tsx` brings the stylesheet and fonts.
 */
export function GlobalErrorShell({ error }: Pick<RootErrorProps, "error">) {
  const { signInHref } = useRootErrorRecovery(error);
  return (
    <main id="main" className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-staff-lg border border-staff-line bg-staff-surface">
        <ErrorState
          headingLevel="h1"
          title={ROOT_ERROR_COPY.title}
          description={ROOT_ERROR_COPY.description}
          action={
            <>
              {/* The root layout threw, so there is no layout to refresh into: load afresh. */}
              <Button
                type="button"
                variant="default"
                size="default"
                onClick={() => window.location.reload()}
              >
                {ROOT_ERROR_COPY.retry}
              </Button>
              {/* A route handler starts sign-in, so this is a full page load, not a Link. */}
              <Button asChild variant="outline" size="default">
                <a href={signInHref}>{ROOT_ERROR_COPY.signIn}</a>
              </Button>
            </>
          }
        />
      </div>
    </main>
  );
}
