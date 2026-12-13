import { ButtonLink, EmptyState } from "@auction/ui/lax";
import { AccountShell } from "./account-shell";

/**
 * The session store cannot be reached: the shared askew state as the page's h1 unless `headingLevel` says the page has one. Retry is a plain
 * link back to the same page (the pages are dynamic), so it works without client JavaScript and
 * re-runs the session load. The page loads with it, so it is not announced.
 */
export function AccountUnavailableState({
  retryHref,
  headingLevel = "h1",
}: {
  retryHref: string;
  /** "h2" when the page already has its own h1 above the state. */
  headingLevel?: "h1" | "h2";
}) {
  return (
    <EmptyState
      layout="page"
      headingLevel={headingLevel}
      illustration="askew"
      title="We can’t reach your account right now"
      description="You’re still signed in. This is a temporary problem on our side, so nothing has been changed. Try again in a moment."
      actions={
        <ButtonLink href={retryHref} variant="primary" size="lg">
          Try again
        </ButtonLink>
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
