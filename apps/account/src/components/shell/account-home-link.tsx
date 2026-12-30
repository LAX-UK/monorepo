import { FOCUS_RING } from "@auction/branding";
import { LaxLockup } from "@auction/marketing-ui";
import { cn } from "@auction/ui";

/**
 * The lax account lockup as a link home, as in the other lax headers: the compact lockup below
 * `lg` and the full one from `lg`, a name for screen readers and the kit focus ring.
 */
export function AccountHomeLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <a
      href="/"
      aria-label="lax account home"
      className={cn("flex min-h-11 shrink-0 items-center rounded-sm", FOCUS_RING)}
      {...(onNavigate ? { onClick: onNavigate } : {})}
    >
      <LaxLockup kind="account-compact" className="block h-8 w-auto text-logo-ink lg:hidden" />
      <LaxLockup kind="account" className="hidden h-10 w-auto text-logo-ink lg:block" />
    </a>
  );
}
