import "@auction/marketing-ui/artwork-viewer.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isViewerFixtureAvailable } from "./fixture-gate";
import { parseScenario } from "./fixtures";
import { ViewerFixture } from "./viewer-fixture.client";

export const metadata: Metadata = {
  title: "Artwork viewer on fixture pictures",
  robots: { index: false, follow: false },
};

// The gate reads the environment of the running server, and the scenario comes from the address.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The shared artwork viewer on fixture pictures, for the browser tests (pinch, double-tap, swipe,
 * pan at the edges) and the screenshots. `?scenario=` picks the pictures (fitted, loading, failed,
 * one, video) and `?open=1` opens the viewer on load. Development and test runs only: a production
 * build answers 404 unless started with `CARD_FIXTURE_REVIEW=1`.
 */
export default async function ArtworkViewerFixturePage({ searchParams }: Props) {
  if (!isViewerFixtureAvailable()) notFound();
  const query = await searchParams;
  return (
    <main className="min-h-dvh bg-surface px-4 pb-8 pt-28 text-on-surface md:px-8">
      <h1 className="mb-6 font-display text-2xl">Artwork viewer</h1>
      <ViewerFixture scenario={parseScenario(query.scenario)} autoOpen={query.open === "1"} />
    </main>
  );
}
