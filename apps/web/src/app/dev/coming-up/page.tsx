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

const TITLES = [
  "Winter Evening Sale",
  "Modern & Contemporary",
  "Prints & Multiples",
  "Books, Manuscripts, Coins & Medals",
];
const DATES = [
  ["24 Dec", "Thu · 10:00 GMT", "2026-12-24T10:00:00.000Z"],
  ["12 Jan", "Tue · 18:00 GMT", "2027-01-12T18:00:00.000Z"],
  ["25 Jan", "Mon · 10:00 GMT · 2027", "2027-01-25T10:00:00.000Z"],
  ["9 Mar", "Tue · 19:00 GMT · 2027", "2027-03-09T19:00:00.000Z"],
] as const;

function sale(n: number, over: Partial<HomeComingUpRow> = {}): HomeComingUpRow {
  const [dateMain, dateSub, startsAt] = DATES[n - 1] ?? DATES[0];
  return {
    id: `sale-${n}`,
    href: `/sales/fixture-sale-${n}`,
    dateMain,
    dateSub,
    startsAt,
    time: null,
    title: TITLES[n - 1] ?? "Sale",
    meta: "In the room, London · 6 lots",
    consign: null,
    ...over,
  };
}

const consign = (n: number): Partial<HomeComingUpRow> => ({
  meta: "Online · consignments close 15 Jan 2027",
  consign: { href: "/sell", label: "Consign a work" },
  id: `sale-${n}`,
});

const SEE_ALL = { href: "/sales", label: "Auction calendar" };

function section(rows: HomeComingUpRow[]): HomeComingUp {
  return { rows, seeAll: SEE_ALL };
}

const PICTURES = {
  painting: "/demo/lot-painting.svg",
  watch: "/demo/lot-watch.svg",
  car: "/demo/lot-car.svg",
  handbag: "/demo/lot-handbag.svg",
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

/** A row with its strip built by the page's own rule, from fixture lots. */
function withStrip(
  n: number,
  kinds: readonly (keyof typeof PICTURES | null)[],
  lotCount = kinds.length,
): HomeComingUpRow {
  const id = `sale-${n}`;
  return sale(n, {
    meta: `In the room, London · ${lotCount} lots`,
    strip: buildLotStrip({
      sale: hangSale({ id, status: "scheduled" }),
      lots: lotsFor(id, kinds),
      lotCount,
      claimed: new Set(),
      departmentOf: (lot) => lot.categoryId,
    }),
  });
}

const MIXED = ["painting", "watch", "car", "handbag", "watch", "car"] as const;

/** One section per Coming up state the design proves. `?only=<id>` shows a single one. */
const SCENARIOS: { id: string; label: string; comingUp: HomeComingUp }[] = [
  { id: "1", label: "One sale", comingUp: section([withStrip(1, MIXED, 40)]) },
  {
    id: "2",
    label: "Two sales",
    comingUp: section([withStrip(1, MIXED, 40), withStrip(3, MIXED, 12)]),
  },
  {
    id: "4",
    label: "Four sales",
    comingUp: section([
      withStrip(1, MIXED, 40),
      withStrip(2, MIXED, 12),
      withStrip(3, MIXED, 6),
      withStrip(4, MIXED, 8),
    ]),
  },
  {
    id: "under4",
    label: "Under four photographs: no strip",
    comingUp: section([
      withStrip(1, ["painting", "watch", "car", null, null], 5),
      withStrip(2, MIXED, 6),
    ]),
  },
  {
    id: "consign",
    label: "Before its catalogue",
    comingUp: section([sale(1, consign(1)), sale(2, { time: { text: "Opens in 3 days" } })]),
  },
  {
    id: "long-title",
    label: "A 60-character title",
    comingUp: section([
      withStrip(1, MIXED, 40),
      sale(3, { title: "The Collection of a Distinguished Private Gentleman, Part Two" }),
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
