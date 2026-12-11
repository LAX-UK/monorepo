import { cn } from "@auction/ui";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import type { ReactNode } from "react";
import { marketingArtistInitials } from "./marketing-artist-initials.js";

/**
 * The round frame for an artist's portrait on a row or summary. Without a portrait it draws the
 * hatch in a circle with the artist's initials, the same look a portrait that fails to load has
 * (`MediaImage shape="circle" monogram`), so one artist never has two looks. The caller sizes the
 * frame with `className`; the portrait, when there is one, fills it.
 */
export function ArtistAvatarFrame({
  name,
  portrait,
  className,
}: {
  name: string;
  /** The portrait, a circular `MediaImage` with `monogram`; initials on the hatch when omitted. */
  portrait?: ReactNode;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("relative block shrink-0 overflow-hidden rounded-full", className)}
    >
      {portrait ?? <MediaPlaceholder shape="circle" monogram={marketingArtistInitials(name)} />}
    </span>
  );
}
