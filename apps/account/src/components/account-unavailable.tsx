import { Button } from "@/components/account-button";
import { EmptyState } from "@auction/ui/lax/empty-state";
import { AccountShell } from "./account-shell";

/**
 * The session store cannot be reached: the shared askew state as the page's h1. Retry is a plain
 * link back to the same page (the pages are dynamic), so it works without client JavaScript and
 * re-runs the session load. The page loads with it, so it is not announced.
 */
export function AccountUnavailableState({ retryHref }: { retryHref: string }) {
  return (
    <EmptyState
      layout="page"
      illustration="askew"
      title="We can’t reach your account right now"
      description="You’re still signed in. This is a temporary problem on our side, so nothing has been changed. Try again in a moment."
      actions={
        <Button asChild variant="cta" size="lg">
          <a href={retryHref}>Try again</a>
        </Button>
      }
    />
  );
}

/** Shown when the session store cannot be reached, in the Account shell. */
export function AccountUnavailable({ retryHref }: { retryHref: string }) {
  return (
    <AccountShell>
      <AccountUnavailableState retryHref={retryHref} />
    </AccountShell>
  );
}
