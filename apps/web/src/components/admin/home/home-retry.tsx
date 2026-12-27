import type { LinkComponent } from "@auction/ui/lax/link";

/** How "Try again" looks wherever Home offers it, as a link or as a button. */
export const HOME_RETRY_CLASS =
  "text-staff-xs font-medium text-staff-fg underline underline-offset-2 outline-none focus-visible:outline-2 focus-visible:outline-staff-focus focus-visible:outline-solid";

/** "Try again": the same page again, so the block asks its source once more. */
export function HomeRetry({ href, StateLink }: { href: string; StateLink: LinkComponent }) {
  return (
    <StateLink href={href} className={HOME_RETRY_CLASS}>
      Try again
    </StateLink>
  );
}
