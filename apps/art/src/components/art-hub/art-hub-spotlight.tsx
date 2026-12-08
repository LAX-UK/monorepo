import { ArtSectionHeader } from "@/components/layout/art-section";
import { ART_HUB_HEADINGS, type ArtHubSpotlightVm } from "@/lib/editorial/art-hub.vm";
import { CARD_LINK_CARD, CardLink, MarketingArrowRightIcon } from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { SpotlightInitials, SpotlightPortrait } from "./art-hub-spotlight-portrait.client";

function SpotlightCard({ artist, solo }: { artist: ArtHubSpotlightVm; solo: boolean }) {
  return (
    <article
      className={cn(
        "lax-card group flex flex-col gap-5",
        CARD_LINK_CARD,
        // A lone artist sits beside their introduction only while the portrait shows; a portrait
        // that fails drops its img, so the card stacks like one with no portrait.
        solo &&
          "md:has-[img]:grid md:has-[img]:grid-cols-2 md:has-[img]:items-center md:has-[img]:gap-12",
      )}
      data-testid="art-hub-spotlight-card"
    >
      {artist.imageUrl ? (
        <SpotlightPortrait name={artist.name} src={artist.imageUrl} />
      ) : (
        <SpotlightInitials name={artist.name} />
      )}
      <div className="flex flex-col gap-3">
        <h3 className="font-headline text-2xl font-medium leading-tight text-on-surface md:text-[2rem]">
          <CardLink href={artist.href}>{artist.name}</CardLink>
        </h3>
        {artist.caption ? (
          <p className="text-sm leading-5 text-on-surface-variant">{artist.caption}</p>
        ) : null}
        {artist.intro ? (
          <p className="line-clamp-3 max-w-[60ch] text-base leading-7 text-on-surface-variant">
            {artist.intro}
          </p>
        ) : null}
        <span
          aria-hidden
          className="inline-flex items-center gap-2 text-sm font-medium text-on-surface underline underline-offset-4"
        >
          Discover the artist
          <MarketingArrowRightIcon className="size-4" />
        </span>
      </div>
    </article>
  );
}

/**
 * "In the spotlight" (Figma `1010:20329`): two artists side by side, each a large portrait with
 * their name and a short introduction; a single artist sits beside their introduction instead.
 */
export function ArtHubSpotlight({ artists }: { artists: readonly ArtHubSpotlightVm[] }) {
  if (artists.length === 0) return null;
  const solo = artists.length === 1;
  return (
    <section aria-labelledby="art-hub-spotlight-title" className="flex flex-col gap-6">
      <ArtSectionHeader
        headingId="art-hub-spotlight-title"
        title={ART_HUB_HEADINGS.spotlight}
        viewAllHref="/artists"
        viewAllSrLabel="artists"
      />
      <ul
        aria-label="Featured artists"
        className={cn("grid gap-x-6 gap-y-12", !solo && "md:grid-cols-2")}
      >
        {artists.map((artist) => (
          <li key={artist.slug}>
            <SpotlightCard artist={artist} solo={solo} />
          </li>
        ))}
      </ul>
    </section>
  );
}
