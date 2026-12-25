import { HomeLotGrid } from "@/components/sections/home/sections/home-lot-grid";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Lot card on fixture data",
  "The Bid lot card on fixture data.",
);

const LOT: HomeLotCard = {
  id: "fixture-lot-1",
  // The card opens this same page with `?opened=lot`, so the browser test needs no lot page.
  href: "/dev/work-card?opened=lot",
  title: "Flow Field No. 7",
  imageAlt: "Flow Field No. 7, by A. Painter.",
  artistName: "A. Painter",
  image: { src: "/demo/flow-field-no-7.jpg" },
  displayStyle: "wall",
  watchable: true,
  status: "scheduled",
  lotLabel: "Lot 7",
  estimate: "£4,000 – £6,000",
  line: { label: "Starting bid", value: "£3,000", time: "none", startsAt: null, endsAt: null },
};

/**
 * The Bid lot card on fixture data, for the browser test and the screenshots. Development and
 * test runs only: a production build answers 404 unless started with `COVER_FIXTURE_REVIEW=1`.
 */
export default function WorkCardFixturePage() {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  return (
    <main className="min-h-dvh bg-surface px-4 pb-8 pt-28 text-on-surface md:px-8">
      <div className="mx-auto max-w-[22rem] [&_ul]:!grid-cols-1">
        <HomeLotGrid
          lots={[LOT]}
          label="Lot card"
          watch={{ isAuthenticated: false, watchedLotIds: [], canParticipate: true }}
        />
      </div>
    </main>
  );
}
