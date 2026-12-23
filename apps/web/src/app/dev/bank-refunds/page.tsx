import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BankRefundScenarios } from "./scenarios";

export const metadata: Metadata = metadataForPrivate(
  "Bank refund scenarios",
  "The Bank refunds screens in every state, on fixture data.",
);

type Props = { searchParams: Promise<{ only?: string }> };

/**
 * The Bank refunds screens on fixture data, one block per state, for the screenshots. `?only=<id>`
 * shows one. Development and test runs only: a production build answers 404 unless started with
 * `COVER_FIXTURE_REVIEW=1`. Nothing here reaches the API: the actions are stand-ins.
 */
export default async function BankRefundsFixturePage({ searchParams }: Props) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { only } = await searchParams;
  return <BankRefundScenarios {...(only ? { only } : {})} />;
}
