import { ArtworkDetailState } from "@/components/artwork/artwork-detail-state";
import { CatalogueGrid } from "@/components/catalogue-grid";
import { ShopInlineLink } from "@/components/shop-inline-link";
import { EDITION_UNLISTED_COPY } from "@/content/artwork-edition-copy";
import type { PublicArtworkSummary } from "@auction/shop-contracts";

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
        <ShopInlineLink href="/artworks?sort=newest" className="shop-detail__action">
          {EDITION_UNLISTED_COPY.newEditionsLink}
        </ShopInlineLink>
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
