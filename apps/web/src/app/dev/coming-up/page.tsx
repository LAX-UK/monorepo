import { HomeComingUpSection } from "@/components/sections/home/sections/home-coming-up";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { comingUpScenarios } from "./scenarios";

export const metadata: Metadata = metadataForPrivate(
  "Coming up scenarios",
  "Every Coming up scenario on fixture data.",
);

type Props = { searchParams: Promise<{ only?: string; signedIn?: string }> };

/**
 * The Coming up section on fixture data, one block per design scenario, for the browser test and
 * the screenshots. `?only=<id>` shows one; `?signedIn=1` draws Remind me as a signed-in buyer
 * sees it. Development and test runs only: a production build answers 404 unless started with
 * `COVER_FIXTURE_REVIEW=1`.
 */
export default async function ComingUpFixturePage({ searchParams }: Props) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { only, signedIn } = await searchParams;
  return (
    <main className="min-h-dvh bg-surface text-on-surface">
      {comingUpScenarios(new Date())
        .filter((scenario) => !only || scenario.id === only)
        .map((scenario) => (
          <div key={scenario.id} id={scenario.id}>
            <HomeComingUpSection comingUp={scenario.comingUp} signedIn={signedIn === "1"} />
          </div>
        ))}
    </main>
  );
}
