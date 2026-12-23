"use client";

import type { StatusPresentationContext } from "@/lib/presenters/status/core";
import {
  type AdminStatusDomain,
  resolveDotStatusPresentation,
} from "@/lib/presenters/status/resolver";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { dotToneToBadgeTone } from "@auction/ui/lib/status-presentation-bridge";

export type StatusChipProps = {
  domain: AdminStatusDomain;
  status: string;
  context?: StatusPresentationContext;
  label?: string;
  className?: string;
};

/** Domain status → registry → kit status badge. */
export function StatusChip({ domain, status, context, label, className }: StatusChipProps) {
  const presentation = resolveDotStatusPresentation(domain, status, context);
  return (
    <StatusBadge tone={dotToneToBadgeTone(presentation.tone)} {...(className ? { className } : {})}>
      {label ?? presentation.label}
    </StatusBadge>
  );
}
