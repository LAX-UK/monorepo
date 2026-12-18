import type { LotStatus } from "@auction/types";
import type { StatusPresentation } from "@auction/ui/lax/status-badge";
import { resolveLotStatusPresentation } from "./resolver";

export type LotDotStatusContext = "sale-board" | "global";

export type LotDotStatusInput = {
  status: LotStatus;
  winnerId?: string | null | undefined;
  context?: LotDotStatusContext;
};

/** Label + kit badge tone. */
export type LotDotStatusPresentation = StatusPresentation;

/**
 * The resolver's variants are already kit tones (live, success, info, warning, danger, neutral),
 * so this is the same tone the older dot-pill bridge produced (critical → danger).
 */
function fromResolver(status: LotStatus, context?: { winnerId: string | null | undefined }) {
  const { label, variant } = resolveLotStatusPresentation(status, context);
  return { label, tone: variant } satisfies LotDotStatusPresentation;
}

/** Lot status label + tone for lot rows (sale board + global list). */
export function lotDotStatusPresentation(input: LotDotStatusInput): LotDotStatusPresentation {
  const { status, winnerId, context = "sale-board" } = input;

  if (status === "cancelled" || status === "voided") {
    if (context === "sale-board") {
      return { label: "Withdrawn", tone: "warning" };
    }
    const label = status === "cancelled" ? "Cancelled" : "Voided";
    return { label, tone: "danger" };
  }

  if (status === "scheduled" && context === "sale-board") {
    return { label: "Not started", tone: "neutral" }; // ring, like the sale card "Upcoming"
  }

  if (status === "draft") {
    // Not started either: a neutral ring (the shared resolver, owned by A1, still says info).
    return { label: fromResolver(status).label, tone: "neutral" };
  }

  if (status === "ended" && context === "global") {
    return fromResolver("ended");
  }

  if (status === "active" && context === "sale-board") {
    return { label: "Live", tone: "live" };
  }

  const lotContext = status === "ended" && winnerId !== undefined ? { winnerId } : undefined;
  // Ended: Sold is success and Unsold neutral, straight from the resolver's variants.
  return fromResolver(status, lotContext);
}
