import { ArtPageHeader } from "@/components/art-page-header";
import { ArtStatusState, ArtStatusStateLink } from "@/components/art-status-state";
import { ArtArtworkGrid } from "@/components/catalogue/art-artwork-grid";
import { ArtArtworkList } from "@/components/catalogue/art-artwork-list";
import { ArtObjectTypeTiles } from "@/components/catalogue/art-object-type-tiles";
import { ArtworkCatalogueBrowse } from "@/components/catalogue/artwork-catalogue-browse";
import { ArtHeroSignal } from "@/components/header/art-hero-signal.client";
import { artServices } from "@/lib/art-services.server";
import {
  type ArtworkCatalogueSearchParams,
  artworkCatalogueClearHref,
  artworkCatalogueHref,
} from "@/lib/catalogue/artwork-catalogue-params";
import { composeArtworksPage } from "@/lib/catalogue/artworks-page.composer";
import { ART_ARTWORKS_VIEW_ROUTE_KEY } from "@/lib/catalogue/catalogue-view";
import { resolveArtCatalogueView } from "@/lib/catalogue/catalogue-view.server";
import { MARKETING_PAGE_SHELL } from "@auction/branding";
import {
  AFTER_LIVE_PICTURE_TITLE,
  MarketingCatalogView,
  MarketingPageTitle,
} from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";

/**
 * Shared body of `/artworks` and the medium landings (`/paintings`, `/prints`, `/sculptures`).
 *
 * These routes deliberately have no `loading.tsx`. Filters, sort and pagination only change the
 * query string, so Next re-renders the page inside the same, already visible loading boundary.
 * When a streamed RSC row lands mid-render there, the React build bundled with Next 15.5 drops
 * the retry and the transition never commits (production only): the URL and results stay put.
 * Without the boundary the pending render suspends at the root, which React does retry, and the
 * browse toolbar's transition keeps the old results dimmed until the new ones are ready.
 */
export async function ArtArtworksCataloguePage({
  params,
}: {
  params: ArtworkCatalogueSearchParams;
}) {
  const [vm, view] = await Promise.all([
    composeArtworksPage(artServices, params),
    resolveArtCatalogueView(ART_ARTWORKS_VIEW_ROUTE_KEY, params.view),
  ]);

  return (
    <>
      {vm.landingHero ? (
        <MarketingPageTitle
          variant="photo"
          title={vm.landingHero.title}
          subtitle={vm.landingHero.description}
          image={{
            src: vm.landingHero.imageUrl,
            alt: "" /* alt: mood picture behind the page title */,
          }}
          priority
          underHeader
          heroSignal={<ArtHeroSignal />}
        />
      ) : null}
      <div
        className={cn(
          MARKETING_PAGE_SHELL,
          "flex flex-col gap-8",
          vm.landingHero ? `${AFTER_LIVE_PICTURE_TITLE} pb-6 lg:pb-10` : "py-6 lg:py-10",
        )}
      >
        {vm.landingHero ? null : <ArtPageHeader title={vm.title} />}

        <ArtObjectTypeTiles tiles={vm.objectTypeTiles} />

        <ArtworkCatalogueBrowse
          state={vm.state}
          categories={vm.categories}
          artists={vm.artists}
          mediumOptions={vm.mediumOptions}
          saleStateOptions={vm.saleStateOptions}
          resultCount={vm.resultCount}
          view={view}
        >
          <section aria-labelledby="art-artworks-results">
            <h2 id="art-artworks-results" className="sr-only">
              Results
            </h2>
            {vm.failed ? (
              <ArtStatusState
                variant="error"
                title="Catalogue unavailable"
                description="We could not load artworks. Try again shortly."
                actions={
                  <ArtStatusStateLink href={artworkCatalogueHref(vm.state)}>
                    Retry
                  </ArtStatusStateLink>
                }
              />
            ) : vm.cards.length === 0 ? (
              <ArtStatusState
                variant="empty"
                icon="search"
                title="No artworks match"
                description={
                  vm.hasActiveFilters
                    ? "Try removing a filter or searching for another title or artist."
                    : "There are no published works yet. Check back soon."
                }
                {...(vm.hasActiveFilters
                  ? {
                      actions: (
                        <ArtStatusStateLink href={artworkCatalogueClearHref()}>
                          Clear filters
                        </ArtStatusStateLink>
                      ),
                    }
                  : {})}
              />
            ) : (
              <MarketingCatalogView
                value={view}
                grid={
                  <ArtArtworkGrid
                    cards={vm.cards}
                    favoriteAuth={vm.favoriteAuth}
                    priorityCount={2}
                  />
                }
                list={<ArtArtworkList cards={vm.cards} favoriteAuth={vm.favoriteAuth} />}
              />
            )}
          </section>
        </ArtworkCatalogueBrowse>

        {vm.nextPageHref ? (
          <nav aria-label="Pagination" className="flex justify-center">
            <ButtonLink Link={Link} variant="secondary" size="lg" href={vm.nextPageHref}>
              Next page
            </ButtonLink>
          </nav>
        ) : null}
      </div>
    </>
  );
}
