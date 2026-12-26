"use client";

import { Notice, StaffButton } from "@auction/staff-ui";
import { useRouter } from "next/navigation";

/** Stands in for a bid ceiling that could not be read, with a way to try again. */
export function CeilingLoadNotice({ subject }: { subject: "lot" | "sale" }) {
  const router = useRouter();
  return (
    <Notice
      tone="warning"
      title="The ceiling could not load"
      actions={
        <StaffButton size="sm" variant="secondary" onClick={() => router.refresh()}>
          Try again
        </StaffButton>
      }
    >
      The bid ceiling for this {subject} could not be read, so it cannot be shown or changed right
      now.
    </Notice>
  );
}
