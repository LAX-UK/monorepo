import { HomeComingUpSection } from "@/components/sections/home/sections/home-coming-up";
import type { HomeComingUp, HomeComingUpRow } from "@/lib/home-sections/types";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Coming up scenarios",
  "Every Coming up scenario on fixture data.",
);

const COVER = {
  src: "/demo/flow-field-no-7.jpg",
  alt: "",
  focal: { x: 0.5, y: 0.5 },
};

function sale(n: number, over: Partial<HomeComingUpRow> = {}): HomeComingUpRow {
  return {
    id: `sale-${n}`,
    href: `/sales/fixture-sale-${n}`,
    dateMain: `${9 + n} Nov`,
    dateSub: "Tue · 18:00 GMT",
    title: ["Winter Evening Sale", "Modern & Contemporary", "Prints & Multiples"][n - 1] ?? "Sale",
    meta: "In the room, London · 6 lots",
    typeLabel: "In the room, London",
    lotsLabel: "6 lots",
    image: COVER,
    time: { text: "Opens Tue 10 Nov, 18:00 GMT · in 4 days" },
    action: { href: `/sales/fixture-sale-${n}`, label: "Preview" },
    ...over,
  };
}

const consign = (n: number): Partial<HomeComingUpRow> => ({
  lotsLabel: null,
  meta: "Online",
  action: { href: "/sell", label: "Consign a work" },
  id: `sale-${n}`,
});

const SEE_ALL = { href: "/auctions", label: "See all" };

function section(rows: HomeComingUpRow[]): HomeComingUp {
  return { rows, layout: rows.length === 1 ? "feature" : "row", seeAll: SEE_ALL };
}

/** One section per Coming up state the design proves. `?only=<id>` shows a single one. */
const SCENARIOS: readonly { id: string; label: string; comingUp: HomeComingUp }[] = [
  { id: "1", label: "One sale", comingUp: section([sale(1)]) },
  { id: "2", label: "Two sales", comingUp: section([sale(1), sale(2)]) },
  { id: "3", label: "Three sales", comingUp: section([sale(1), sale(2), sale(3)]) },
  { id: "consign", label: "Before its catalogue", comingUp: section([sale(1, consign(1))]) },
  {
    id: "preview-consign",
    label: "Preview and Consign a work",
    comingUp: section([sale(1), sale(2, consign(2)), sale(3)]),
  },
  {
    id: "nocover",
    label: "No cover",
    comingUp: section([sale(1, { image: null })]),
  },
  {
    id: "nocover3",
    label: "Three, one without a cover",
    comingUp: section([sale(1), sale(2, { image: null }), sale(3)]),
  },
  {
    id: "long-title",
    label: "A 60-character title",
    comingUp: section([
      sale(1, { title: "The Collection of a Distinguished Private Gentleman, Part Two" }),
      sale(2),
    ]),
  },
];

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
      {SCENARIOS.filter((scenario) => !only || scenario.id === only).map((scenario) => (
        <div key={scenario.id} id={scenario.id}>
          <HomeComingUpSection comingUp={scenario.comingUp} signedIn={signedIn === "1"} />
        </div>
      ))}
    </main>
  );
}
