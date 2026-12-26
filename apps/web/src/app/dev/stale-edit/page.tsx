import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StaleEditScenarios } from "./scenarios";

export const metadata: Metadata = metadataForPrivate(
  "Stale edit scenarios",
  "The lot and sale edit forms, ready to save over a change someone else made.",
);

type Props = { searchParams: Promise<{ only?: string }> };

/**
 * The real lot and sale edit forms on fixture data, for the conflict screenshots: the form is
 * saved, and the screenshot script answers the save with the API's 409 `stale_version`. `?only=lot`,
 * `?only=sale` or `?only=catalog` shows one. Development and test runs only: a production build answers 404
 * unless started with `COVER_FIXTURE_REVIEW=1`. Nothing here reaches the API.
 */
export default async function StaleEditFixturePage({ searchParams }: Props) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { only } = await searchParams;
  return (
    <StaleEditScenarios
      {...(only === "lot" || only === "sale" || only === "catalog" ? { only } : {})}
    />
  );
}
