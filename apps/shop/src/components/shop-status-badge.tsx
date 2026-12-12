import type { ShopStatusPresentation } from "@/lib/presenters/shop-status-presentation";
import { StatusBadge, type StatusBadgeTone } from "@auction/ui/lax/status-badge";

/**
 * The kit tone for each tone Shop's status presentations use. Work in progress reads as info,
 * work the house has taken on as accepted, and a blocked or failed state as danger.
 */
const BADGE_TONE: Record<ShopStatusPresentation["tone"], StatusBadgeTone> = {
  live: "live",
  sold: "neutral",
  public: "neutral",
  pending: "info",
  draft: "neutral",
  warning: "warning",
  critical: "danger",
  neutral: "neutral",
  info: "info",
  success: "success",
  accent: "accepted",
};

/** A Shop status as the kit's badge: tone, cue and sentence-case label together. */
export function ShopStatusBadge({
  label,
  tone,
  className,
}: {
  label: string;
  tone: ShopStatusPresentation["tone"];
  className?: string;
}) {
  return (
    <StatusBadge tone={BADGE_TONE[tone]} className={className}>
      {label}
    </StatusBadge>
  );
}
