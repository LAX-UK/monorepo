import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReinvoiceScenarios } from "./scenarios";

export const metadata: Metadata = metadataForPrivate(
  "Re-invoice scenarios",
  "The Buyer default card's Re-invoice row in every state, on fixture data.",
);

type Props = { searchParams: Promise<{ only?: string }> };

/**
 * The Re-invoice row on the Buyer default card on fixture data, one block per state, for the
 * screenshots. `?only=<id>` shows one. Development and test runs only: a production build answers
 * 404 unless started with `COVER_FIXTURE_REVIEW=1`. Nothing here reaches the API: the stand-in for
 * the action answers on the page.
 */
export default async function ReinvoiceFixturePage({ searchParams }: Props) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { only } = await searchParams;
  return <ReinvoiceScenarios {...(only ? { only } : {})} />;
}
