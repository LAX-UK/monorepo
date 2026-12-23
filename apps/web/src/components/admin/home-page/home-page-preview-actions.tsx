"use client";

import { StaffButton } from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Builds the preview again. The page runs on the server, so a refresh asks it to render again; the
 * button shows its busy state at its own width and the section keeps its place.
 */
export function PreviewRefreshButton({
  label = "Refresh",
  variant = "secondary",
}: {
  label?: string;
  variant?: "secondary" | "primary";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <StaffButton
      size="sm"
      variant={variant}
      loading={pending}
      className="max-sm:w-full"
      onClick={() => startTransition(() => router.refresh())}
    >
      {label}
    </StaffButton>
  );
}
