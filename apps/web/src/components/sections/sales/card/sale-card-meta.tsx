import { MarkerChip } from "@auction/ui/lax/marker-chip";
import { cn } from "@auction/ui/lib/utils";
import { MapPin } from "lucide-react";

type Props = {
  itemsLabel?: string | null;
  locationLabel?: string | null;
  /** Where the sale is bid on, when that is a partner's site: drawn as the outlined chip. */
  platformMarker?: string | undefined;
  className?: string;
};

/** Items count, location and the platform marker (SRP). */
export function SaleCardMeta({ itemsLabel, locationLabel, platformMarker, className }: Props) {
  const hasItems = Boolean(itemsLabel?.trim());
  const hasLocation = Boolean(locationLabel?.trim());
  if (!hasItems && !hasLocation && !platformMarker) return null;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {hasItems ? (
        <span className="font-body text-sm font-normal leading-snug text-on-surface-variant">
          {itemsLabel}
        </span>
      ) : null}
      {hasLocation ? (
        <p className="flex items-center gap-1 font-body text-sm font-normal leading-snug text-on-surface-variant">
          <MapPin className="size-4 shrink-0 text-on-surface-variant" aria-hidden />
          <span>{locationLabel}</span>
        </p>
      ) : null}
      {platformMarker ? <MarkerChip outbound>{platformMarker}</MarkerChip> : null}
    </div>
  );
}
