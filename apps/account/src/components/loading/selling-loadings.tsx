import { Skeleton } from "@auction/ui/lax/skeleton";
import { AccountPageLoading, SectionLoading } from "./account-loading";
import {
  HeaderSkeleton,
  ListCardSkeleton,
  PanelSkeleton,
  SectionSkeleton,
  StagesCardSkeleton,
  StatsSkeleton,
} from "./skeleton-parts";

/**
 * The tabs to the seller's other tools, under the title, as `TabNav` draws them: a hairline under
 * a row of 40px tabs, each with 10px of padding either side of its label.
 */
function TabsSkeleton() {
  return (
    <div className="flex border-b border-lax-line">
      <div className="flex items-center gap-0.5">
        {["w-16", "w-20", "w-14"].map((width) => (
          <div key={width} className="flex h-10 items-center px-2.5">
            <Skeleton className={`h-4 ${width}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A Selling page: the title and tabs, then what the page holds. */
function SellingPageLoading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <AccountPageLoading label={label} width="wide">
      <div className="flex flex-col gap-6">
        <HeaderSkeleton />
        <TabsSkeleton />
      </div>
      {children}
    </AccountPageLoading>
  );
}

/** Where the application stands: the "Where it stands" section and its card. */
function ApplicationParts() {
  return (
    <SectionSkeleton description={false}>
      <StagesCardSkeleton />
    </SectionSkeleton>
  );
}

export function SellingApplicationLoading() {
  return (
    <SellingPageLoading label="Loading your application">
      <ApplicationParts />
    </SellingPageLoading>
  );
}

/** The part of the application page that waits on the application. */
export function ApplicationSectionLoading() {
  return (
    <SectionLoading label="Loading your application">
      <ApplicationParts />
    </SectionLoading>
  );
}

/** The artworks and the sales of them: two lists, each under its own title, neither with controls. */
function ArtistSectionsParts() {
  return (
    <>
      <SectionSkeleton description={false}>
        <ListCardSkeleton rows={3} />
      </SectionSkeleton>
      <SectionSkeleton>
        <ListCardSkeleton rows={3} />
      </SectionSkeleton>
    </>
  );
}

export function SellingArtworksLoading() {
  return (
    <SellingPageLoading label="Loading your artworks">
      <ArtistSectionsParts />
    </SellingPageLoading>
  );
}

/** The part of the artworks page that waits on the artist's works and sales. */
export function ArtistSectionsLoading() {
  return (
    <SectionLoading label="Loading your artworks">
      <ArtistSectionsParts />
    </SectionLoading>
  );
}

export function SellingSalesLoading() {
  return (
    <SellingPageLoading label="Loading your sales">
      <StatsSkeleton />
      <ListCardSkeleton rows={4} />
    </SellingPageLoading>
  );
}

/** In-page fallbacks: what a Selling page shows for the part that is still loading. */
export function SellingListLoading({
  label,
  rows = 3,
  control = true,
}: {
  label: string;
  rows?: number;
  /** Each row ends in a button; false for a list whose rows are only read. */
  control?: boolean;
}) {
  return (
    <SectionLoading label={label}>
      <ListCardSkeleton rows={rows} control={control} />
    </SectionLoading>
  );
}

export function SellingStatsListLoading({
  label,
  rows = 3,
  control = true,
}: {
  label: string;
  rows?: number;
  /** Each row ends in a button; false for rows that are only read, as the sales are. */
  control?: boolean;
}) {
  return (
    <SectionLoading label={label}>
      <StatsSkeleton />
      <ListCardSkeleton rows={rows} control={control} />
    </SectionLoading>
  );
}

/** The payouts page's two parts, behind one boundary so only one status is announced. */
export function PayoutsLoading() {
  return (
    <SectionLoading label="Loading your payouts">
      <PanelSkeleton />
      <ListCardSkeleton rows={3} />
    </SectionLoading>
  );
}
