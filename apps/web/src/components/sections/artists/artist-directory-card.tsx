import { ArtistPortraitFrame } from "@/components/marketing/artist-portrait-frame";
import { ArtistWatchHeart } from "@/components/marketing/artist-watch-heart";
import { MediaImage } from "@/components/ui/media-image";
import { artistCardCaption } from "@/lib/artists/artist-card-caption";
import { artistKindMeta } from "@/lib/artists/kind-presenter";
import type { ArtistProfileLinkContext } from "@/lib/marketing/catalog-links";
import { artistProfileHref } from "@/lib/marketing/catalog-links";
import {
  MarketingArtistCard,
  marketingArtistInitials,
} from "@auction/marketing-ui/marketing-artist-card";
import { marketingArtistFactsLine } from "@auction/marketing-ui/marketing-artist-facts";
import type { PublicArtistDirectoryRow } from "@auction/types";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  artist: PublicArtistDirectoryRow;
  watching: boolean;
  isAuthenticated: boolean;
  profileLinkContext?: ArtistProfileLinkContext;
  density?: "default" | "compact";
  /** Heading level for the name; the directory grid and rails set it under their own headings. */
  nameAs?: "h2" | "h3" | "h4";
  className?: string;
};

/**
 * Public artist directory card: the shared `MarketingArtistCard` with Bid's watch heart. An artist
 * with no portrait, hero or work picture keeps the full-size hatched initials placeholder, so
 * every card in a grid has the same picture area.
 */
export function ArtistDirectoryCard({
  artist,
  watching,
  isAuthenticated,
  profileLinkContext,
  density = "default",
  nameAs,
  className,
}: Props) {
  const isCompact = density === "compact";
  const href = artistProfileHref({ id: artist.id, name: artist.displayName }, profileLinkContext);
  const isBrand = artist.kind === "brand" || artist.kind === "marque";
  const kindBadge =
    !isCompact && artist.kind && artist.kind !== "artist"
      ? artistKindMeta(artist.kind).badge
      : null;
  const portraitSrc = artist.portraitUrl ?? artist.heroImageUrl;

  // The flex wrapper's negative margins centre the 44px tap area on the name's first line
  // (20px compact, 24px, 28px from md) without growing the row, as `.lot-card-save` does.
  const heart = (
    <span className={cn("flex", isCompact ? "-my-3 -mr-3" : "-my-2.5 -mr-3 md:-my-2")}>
      <ArtistWatchHeart
        artistId={artist.id}
        artistName={artist.displayName}
        initialWatching={watching}
        isAuthenticated={isAuthenticated}
        loginNextPath={href}
        appearance="quiet"
      />
    </span>
  );

  return (
    <li className={cn("min-w-0", className)}>
      <MarketingArtistCard
        href={href}
        name={artist.displayName}
        nameAs={nameAs ?? (isCompact ? "h3" : "h2")}
        density={density}
        facts={marketingArtistFactsLine({
          nationality: artist.nationality,
          birthYear: artist.birthYear,
          deathYear: artist.deathYear,
        })}
        caption={artistCardCaption(artist)}
        {...(portraitSrc
          ? {
              portrait: (
                <ArtistPortraitFrame
                  src={portraitSrc}
                  alt={isBrand ? "" : `Portrait of ${artist.displayName}`}
                  monogram={marketingArtistInitials(artist.displayName)}
                  sizes={
                    isCompact ? "200px" : "(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw"
                  }
                />
              ),
            }
          : {})}
        {...(!portraitSrc && artist.workImageUrl
          ? {
              work: (
                <MediaImage
                  src={artist.workImageUrl}
                  alt=""
                  label="Work by this artist"
                  sizes={isCompact ? "200px" : "(max-width: 768px) 50vw, 25vw"}
                />
              ),
            }
          : {})}
        withoutImage="placeholder"
        badges={
          artist.featured || artist.verified || kindBadge ? (
            <>
              {artist.featured ? <StatusBadge tone="info">Featured</StatusBadge> : null}
              {artist.verified ? (
                <StatusBadge tone="success" onImage>
                  Verified
                </StatusBadge>
              ) : null}
              {kindBadge ? (
                <StatusBadge tone="neutral" onImage>
                  {kindBadge}
                </StatusBadge>
              ) : null}
            </>
          ) : null
        }
        action={heart}
        actionPlacement="inline"
      />
    </li>
  );
}
