import { lotOutcome } from "@/lib/lot/lot-outcome";
import type { LotStatus } from "@auction/types";
import { presentationToDotStatus } from "@auction/ui/lib/status-presentation-bridge";
import { ADMIN_STATUS_REGISTRY } from "./admin-status-registry";
import { lotStatusLabel, lotStatusToBadgeVariant } from "./catalog";
import type {
  AdminStatusDomain,
  LotStatusContext,
  StatusBadgeVariant,
  StatusDomain,
  StatusPresentation,
  StatusPresentationContext,
} from "./core";

export function adminStatusLabel(domain: AdminStatusDomain, status: string): string {
  return ADMIN_STATUS_REGISTRY[domain]?.label(status) ?? status;
}

export function adminStatusToBadgeVariant(
  domain: AdminStatusDomain,
  status: string,
): StatusBadgeVariant {
  return ADMIN_STATUS_REGISTRY[domain]?.variant(status) ?? "neutral";
}

/** Outcome-aware label + variant for `ended` lots (uses API `winnerId` or list `hasWinner`). */
export function lotEndedPresentation(context?: LotStatusContext): StatusPresentation {
  const outcome = lotOutcome(context);
  if (outcome === "sold") return { label: "Sold", variant: "success" };
  if (outcome === "unsold") return { label: "Unsold", variant: "neutral" };
  return { label: lotStatusLabel.ended, variant: "neutral" };
}

export function resolveLotStatusPresentation(
  status: LotStatus | string,
  context?: LotStatusContext,
): StatusPresentation {
  // Not started yet: a neutral ring, like the sale card's "Upcoming".
  const variant = status === "scheduled" ? "neutral" : lotStatusToBadgeVariant(status);
  if (status === "ended") {
    return lotEndedPresentation(context);
  }
  const label = lotStatusLabel[status as LotStatus] ?? String(status);
  return { label, variant, dot: status === "active" };
}

export function resolveStatusPresentation(
  domain: StatusDomain,
  status: string,
  context?: StatusPresentationContext,
): StatusPresentation {
  if (domain === "lot") {
    return resolveLotStatusPresentation(status, context?.lot);
  }
  const label = adminStatusLabel(domain, status);
  const variant = adminStatusToBadgeVariant(domain, status);
  return { label, variant, dot: variant === "live" };
}

export type DotStatusPresentation = ReturnType<typeof presentationToDotStatus>;

/** Resolver output → Tag-Review chip props. */
export function resolveDotStatusPresentation(
  domain: StatusDomain,
  status: string,
  context?: StatusPresentationContext,
): DotStatusPresentation {
  return presentationToDotStatus(resolveStatusPresentation(domain, status, context));
}

export function resolveLotDotStatusPresentation(
  status: LotStatus | string,
  context?: LotStatusContext,
): DotStatusPresentation {
  return presentationToDotStatus(resolveLotStatusPresentation(status, context));
}

export type {
  AdminStatusDomain,
  LotStatusContext,
  StatusDomain,
  StatusPresentation,
  StatusPresentationContext,
};
