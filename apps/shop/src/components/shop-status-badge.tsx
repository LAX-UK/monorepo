import type { ShopStatusPresentation } from "@/lib/presenters/shop-status-presentation";
import { StatusBadge } from "@auction/ui/lax/status-badge";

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
    <StatusBadge tone={tone} className={className}>
      {label}
    </StatusBadge>
  );
}
