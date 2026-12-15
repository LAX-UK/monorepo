import type { ShopStatusPresentation } from "@/lib/presenters/shop-status-presentation";
import { StatusBadge } from "@auction/ui/lax/status-badge";

/** A Shop status as the kit's badge: tone, cue and sentence-case label together. */
export function ShopStatusBadge({
  label,
  tone,
  shape,
  className,
}: {
  label: string;
  tone: ShopStatusPresentation["tone"];
  /** The cue; omitted, the kit draws the tone's default. */
  shape?: ShopStatusPresentation["shape"];
  className?: string;
}) {
  return (
    <StatusBadge tone={tone} {...(shape ? { shape } : {})} className={className}>
      {label}
    </StatusBadge>
  );
}
