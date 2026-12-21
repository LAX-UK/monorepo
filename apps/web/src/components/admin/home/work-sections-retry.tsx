"use client";

import { StaffButton } from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * "Try again" for a work section that failed to load. It asks the server for the page again, so
 * each block re-reads its own source; a block that now answers replaces its error, and the others
 * are unchanged. The button keeps its label while it works and says it is busy.
 */
export function WorkSectionRetry() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <StaffButton
      type="button"
      variant="secondary"
      size="sm"
      aria-busy={pending}
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      Try again
    </StaffButton>
  );
}
