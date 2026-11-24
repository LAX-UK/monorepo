import { HomeComingUpSection } from "@/components/sections/home/sections/home-coming-up";
import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { buildLotStrip } from "@/lib/home-sections/lot-strip";
import type { HomeComingUp, HomeComingUpRow } from "@/lib/home-sections/types";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Lot } from "@auction/types";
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
const SCENARIOS: { id: string; label: string; comingUp: HomeComingUp }[] = [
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

const PICTURES = {
  painting: "/demo/lot-painting.svg",
  watch: "/demo/lot-watch.svg",
  car: "/demo/lot-car.svg",
  handbag: "/demo/lot-handbag.svg",
  cover: "/demo/flow-field-no-7.jpg",
} as const;

/** Lots of one sale, one per entry: the department and picture each has, estimate falling. */
function lotsFor(saleId: string, kinds: readonly (keyof typeof PICTURES | null)[]): Lot[] {
  return kinds.map((kind, i) =>
    hangLot({
      id: `${saleId}-lot-${i}`,
      saleId,
      lotNumber: i + 1,
      status: "scheduled",
      categoryId: kind ?? "none",
      images: kind ? [PICTURES[kind]] : [],
      marketingDetails: {
        estimate: { low: String(90000 - i * 1000), high: "100000", currency: "GBP" },
      },
    }),
  );
}

/** A card with its strip built by the page's own rule, from fixture lots. */
function withStrip(
  n: number,
  layout: "feature" | "row",
  kinds: readonly (keyof typeof PICTURES | null)[],
  lotCount = kinds.length,
): HomeComingUpRow {
  const id = `sale-${n}`;
  return sale(n, {
    meta: `In the room, London · ${lotCount} lots`,
    lotsLabel: `${lotCount} lots`,
    strip: buildLotStrip({
      sale: hangSale({ id, status: "scheduled" }),
      lots: lotsFor(id, kinds),
      lotCount,
      layout,
      claimed: new Set(),
      departmentOf: (lot) => lot.categoryId,
    }),
  });
}

// Five different pictures first, so a feature card never shows one picture twice.
const MIXED = ["painting", "watch", "car", "handbag", "cover", "watch"] as const;
// A sale of only cars: the department cap lifts and the strip still shows.
const ONLY_CARS = ["car", "car", "car", "car", "car", "car"] as const;

SCENARIOS.push(
  {
    id: "strip1",
    label: "One sale with a strip",
    comingUp: section([withStrip(1, "feature", MIXED, 40)]),
  },
  {
    id: "strip2",
    label: "Two sales with strips",
    comingUp: section([
      withStrip(1, "row", MIXED, 40),
      withStrip(2, "row", ["painting", "watch", "car", "handbag"], 4),
    ]),
  },
  {
    id: "strip3",
    label: "Three sales with strips",
    comingUp: section([
      withStrip(1, "row", MIXED, 40),
      withStrip(2, "row", MIXED, 12),
      withStrip(3, "row", ONLY_CARS, 6),
    ]),
  },
  {
    id: "mixed",
    label: "A mixed sale: painting, watch, car, handbag",
    comingUp: section([
      withStrip(1, "row", ["painting", "watch", "car", "handbag"], 24),
      withStrip(2, "row", ["painting", "watch", "car", "handbag"], 4),
    ]),
  },
  {
    id: "under4",
    label: "Under four photographs: no strip",
    comingUp: section([
      withStrip(1, "row", ["painting", "watch", "car", null, null], 5),
      withStrip(2, "row", MIXED, 6),
    ]),
  },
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
      {SCENARIOS.filter((scenario) => !only || scenario.id === only).map((scenario) => (
        <div key={scenario.id} id={scenario.id}>
          <HomeComingUpSection comingUp={scenario.comingUp} signedIn={signedIn === "1"} />
        </div>
      ))}
    </main>
  );
}
