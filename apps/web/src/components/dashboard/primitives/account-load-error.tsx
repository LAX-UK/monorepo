"use client";

import { DashboardEmptyState } from "@/components/dashboard/primitives/dashboard-empty-state";
import { Button } from "@auction/ui/lax/button";
import { NoticeLive } from "@auction/ui/lax/notice-live";
import { RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export const CLIENT_SERVICES_HREF = "/contact";

export type AccountLoadErrorProps = {
  /** Names what failed: "We couldn't load your bids". */
  title: string;
  /** Says it is on our side and what is still safe. */
  description: string;
  /** Tries again; reloads the page's data when not given. */
  onRetry?: () => void;
  /** Tries again by opening this address (a download or a route) instead of reloading the page. */
  retryHref?: string;
  /** `h1` when the failure is the whole page, so the page still has its one main heading. */
  headingLevel?: "h1" | "h2";
  /** `hero` when the failure is the whole page; `quiet` inside a list's card on a page that still works. */
  variant?: "hero" | "quiet";
};

/**
 * An account page whose list did not load: the askew frame, a calm sentence that it is on our
 * side, "Try again" and a way to reach client services. The same drawing and layout as the
 * empty states, so failure never looks like a broken page.
 */
export function AccountLoadError({
  title,
  description,
  onRetry,
  retryHref,
  headingLevel = "h2",
  variant = "hero",
}: AccountLoadErrorProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const retry = onRetry ?? (() => startTransition(() => router.refresh()));
  return (
    <NoticeLive assertive>
      <DashboardEmptyState
        variant={variant}
        headingLevel={headingLevel}
        illustration="error"
        title={title}
        description={description}
        action={
          <>
            {retryHref ? (
              <Button variant="primary" asChild>
                {/* A plain link: the address answers with a file or a redirect, not a page. */}
                <a href={retryHref}>
                  <RotateCw aria-hidden />
                  Try again
                </a>
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                icon={<RotateCw aria-hidden />}
                loading={pending}
                onClick={retry}
              >
                {pending ? "Trying again…" : "Try again"}
              </Button>
            )}
            <Button variant="ghost" asChild>
              <Link href={CLIENT_SERVICES_HREF}>Contact client services</Link>
            </Button>
          </>
        }
      />
    </NoticeLive>
  );
}
