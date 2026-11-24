import { ArtworkDetailState } from "@/components/artwork/artwork-detail-state";
import { CatalogueGrid } from "@/components/catalogue-grid";
import { EDITION_UNLISTED_COPY } from "@/content/artwork-edition-copy";
import type { PublicArtworkSummary } from "@auction/shop-contracts";
import Link from "next/link";

/** A removed or unlisted edition: says so, and offers other editions and the newest ones. */
export function ArtworkUnlistedState({ editions }: { editions: readonly PublicArtworkSummary[] }) {
  return (
    <ArtworkDetailState
      illustration="ticket"
      eyebrow={EDITION_UNLISTED_COPY.eyebrow}
      title={EDITION_UNLISTED_COPY.title}
      description={
        editions.length > 0
          ? EDITION_UNLISTED_COPY.descriptionWithEditions
          : EDITION_UNLISTED_COPY.description
      }
      actions={
        <Link
          href="/artworks?sort=newest"
          className="shop-inline-link shop-detail__action shop-focus-ring"
        >
          {EDITION_UNLISTED_COPY.newEditionsLink}
        </Link>
      }
    >
      {editions.length > 0 ? (
        <section aria-labelledby="unlisted-more-heading">
          <h2 id="unlisted-more-heading">{EDITION_UNLISTED_COPY.moreTitle}</h2>
          <CatalogueGrid items={editions} titleLevel={3} />
        </section>
      ) : null}
    </ArtworkDetailState>
  );
}
