import { StatusBadge, type StatusPresentation } from "@auction/ui/lax";
import type * as React from "react";

/**
 * A status map's whole answer as a badge: label, tone, the live dot and the shape. Passing the
 * presentation as one value means a map that sets a shape (Ended is a check, Cancelled an alert)
 * can never lose it to a caller that copied only the tone.
 */
export function StaffStatusBadge({
  status,
  ...rest
}: { status: StatusPresentation } & Omit<
  React.ComponentProps<typeof StatusBadge>,
  "tone" | "shape" | "live" | "children"
>) {
  return (
    <StatusBadge
      tone={status.tone}
      live={status.live ?? false}
      {...(status.shape ? { shape: status.shape } : {})}
      {...rest}
    >
      {status.label}
    </StatusBadge>
  );
}
