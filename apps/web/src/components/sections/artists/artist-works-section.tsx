import { ViewItemListTracker } from "@/components/analytics/view-item-list-tracker";
import { MarketingPaginationControls } from "@/components/marketing/marketing-pagination-controls";
import {
  ArtistOnSaleEmptyState,
  ArtistResultsEmptyState,
} from "@/components/sections/artists/artist-works-empty-state";
import { ArtistWorksGrid } from "@/components/sections/artists/artist-works-grid";
import {
  type ArtistWorks,
  type ArtistWorksTab,
  allArtistWorks,
  artistWorksHref,
  artistWorksPageOf,
  artistWorksTabItems,
} from "@/lib/artists/artist-works";
import { TabNav } from "@auction/ui/lax/tab-nav";
import Link from "next/link";

type Props = {
  artistId: string;
  artistName: string;
  profilePath: string;
  works: ArtistWorks;
  activeTab: ArtistWorksTab;
  /** The page of the active tab, from `?page=`. */
  page?: number;
  currentUserId: string | null;
  watching: boolean;
  isAuthenticated: boolean;
  /** The viewer may take part (bid): staff get no Bid on the works' cards. */
  canParticipate: boolean;
  /** The viewer's watched lots, for each work's save heart. */
  watchedLotIds: readonly string[];
};

/** The artist's works: "All", "On sale" and "Past results" as tabs, each a real address. */
export function ArtistWorksSection({
  artistId,
  artistName,
  profilePath,
  works,
  activeTab,
  page = 1,
  currentUserId,
  watching,
  isAuthenticated,
  canParticipate,
  watchedLotIds,
}: Props) {
  const tabLots =
    activeTab === "results"
      ? works.results
      : activeTab === "on-sale"
        ? works.onSale
        : allArtistWorks(works);
  const { lots, page: currentPage, totalPages } = artistWorksPageOf(tabLots, page);
  const label =
    activeTab === "results" ? "Past results" : activeTab === "on-sale" ? "On sale" : "All works";

  return (
    <section id="works" aria-labelledby="artist-works-heading" className="scroll-mt-24">
      <h2
        id="artist-works-heading"
        className="mb-4 font-headline text-[length:clamp(1.5rem,2.8vw,2rem)] font-medium leading-tight text-on-surface"
      >
        Works
      </h2>
      <TabNav
        label="Works by this artist"
        Link={Link}
        activeId={activeTab}
        items={artistWorksTabItems({ profilePath, works })}
        overflow="scroll"
        className="mb-8"
      />
      {lots.length > 0 ? (
        <>
          <ViewItemListTracker
            listId={`artist:${artistId}:${activeTab}:${currentPage}`}
            listName={`Artist works: ${label}`}
            itemIds={lots.map((l) => l.id)}
          />
          <ArtistWorksGrid
            lots={lots}
            currentUserId={currentUserId}
            label={label}
            watch={{ isAuthenticated, watchedLotIds, loginNextPath: profilePath, canParticipate }}
          />
          {totalPages > 1 ? (
            <MarketingPaginationControls
              ariaLabel="Works pages"
              currentPage={currentPage}
              totalPages={totalPages}
              getPageHref={(target) => artistWorksHref(profilePath, activeTab, target)}
              className="mt-10 flex justify-center border-t border-border-hairline pt-8"
            />
          ) : null}
        </>
      ) : activeTab === "results" ? (
        <ArtistResultsEmptyState artistName={artistName} />
      ) : (
        <ArtistOnSaleEmptyState
          artistId={artistId}
          artistName={artistName}
          watching={watching}
          isAuthenticated={isAuthenticated}
          loginNextPath={profilePath}
        />
      )}
    </section>
  );
}
