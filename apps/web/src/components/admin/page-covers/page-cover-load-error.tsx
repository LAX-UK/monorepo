"use client";

import { ErrorState, StaffButton } from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** The picture form could not be loaded: say so, and offer to try again without leaving the page. */
export function PageCoverLoadError({ message }: { message: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="rounded-staff-lg border border-staff-line bg-staff-surface">
      <ErrorState
        title="The picture could not load"
        description={message}
        action={
          <StaffButton
            size="sm"
            loading={pending}
            onClick={() => startTransition(() => router.refresh())}
          >
            Try again
          </StaffButton>
        }
      />
    </div>
  );
}
