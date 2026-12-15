import { SiteHeader } from "@/components/layout/site-header";
import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import type { MenuDepartmentLookup } from "@/lib/marketing/menu-balance";
import { type MenuResults, selectMenuResults } from "@/lib/marketing/menu-results";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import type { Sale } from "@auction/types";
import { notFound } from "next/navigation";

const NOW = new Date("2026-12-15T09:00:00.000Z");
const img = (n: string) => `/demo/home-lighthouse/fixture-${n}.jpg`;

const departments: MenuDepartmentLookup = new Map([
  ["c-art", "Paintings"],
  ["c-watch", "Watches & clocks"],
  ["c-print", "Prints"],
  ["c-furn", "Furniture"],
  ["c-book", "Books"],
  ["c-car", "Motor cars"],
]);

const coverAsset = (n: string): NonNullable<Sale["coverSlotAssets"]> => ({
  default: {
    src: img(n),
    alt: "",
    focal: { x: 0.5, y: 0.4 },
    width: 1600,
    height: 2000,
    zoom: 1,
    side: "left",
    analysisStatus: "ready",
    colours: null,
    scrim: {},
  },
});

type Spec = {
  id: string;
  title: string;
  category: string;
  end: string;
  /** "top" shows the top lot's picture, "cover" staff's cover, none the hatch. */
  picture?: "top" | "cover";
  image?: string;
  /** The top lot's price, or null for an ATG-run sale with no LAX price. */
  top: string | null;
};

/** An ended sale row, run through the same selector the header uses so the wording is the real wording. */
function ended(spec: Spec): SaleListRow {
  const endTime = new Date(spec.end);
  const sale = hangSale({
    id: spec.id,
    title: spec.title,
    status: "ended",
    categoryIds: [spec.category],
    startTime: new Date(endTime.getTime() - 4 * 24 * 3_600_000),
    endTime,
    ...(spec.picture === "cover" && spec.image ? { coverSlotAssets: coverAsset(spec.image) } : {}),
  });
  return {
    ...saleListRow(sale, []),
    resultsSummary: {
      state: "final",
      lotCount: 50,
      soldCount: 42,
      currency: "GBP",
      totalWithPremium: "50000.00",
      topLot: spec.top ? { lotId: `${spec.id}-top`, priceWithPremium: spec.top } : null,
      topLots:
        spec.picture === "top" && spec.image
          ? [
              {
                ...hangLot({ id: `${spec.id}-top`, saleId: spec.id }),
                lotId: `${spec.id}-top`,
                lotNumber: 1,
                title: "Top lot",
                images: [img(spec.image)],
                price: spec.top
                  ? { amountMinor: Math.round(Number(spec.top) * 100), currency: "GBP" }
                  : null,
              },
            ]
          : [],
      soldAtLaxAuctions: spec.top === null,
      endedAt: spec.end,
    },
  };
}

const rows: SaleListRow[] = [
  ended({
    id: "r1",
    title: "Autumn Furniture Sale",
    category: "c-furn",
    end: "2026-12-10T18:00:00Z",
    picture: "top",
    image: "c",
    top: "8750.00",
  }),
  ended({
    id: "r2",
    title: "Rare Books and Manuscripts",
    category: "c-book",
    end: "2026-12-03T18:00:00Z",
    picture: "cover",
    image: "e",
    top: "3200.00",
  }),
  ended({
    id: "r3",
    title: "Classic Motor Cars",
    category: "c-car",
    end: "2026-11-28T18:00:00Z",
    picture: "top",
    image: "d",
    top: "41500.00",
  }),
  ended({
    id: "r4",
    title: "Modern and Post-War Prints",
    category: "c-print",
    end: "2026-11-21T18:00:00Z",
    picture: "cover",
    image: "b",
    top: null,
  }),
  ended({
    id: "r5",
    title: "Old Masters and British Pictures",
    category: "c-art",
    end: "2026-11-14T18:00:00Z",
    picture: "top",
    image: "a",
    top: "120000.00",
  }),
  ended({
    id: "r6",
    title: "Watches and Clocks",
    category: "c-watch",
    end: "2026-11-07T18:00:00Z",
    top: "6400.00",
  }),
];

const longTitle = ended({
  id: "long",
  title: "The Very Long Collection of Eighteenth-Century English Furniture and Works of Art",
  category: "c-furn",
  end: "2026-12-10T18:00:00Z",
  picture: "top",
  image: "c",
  top: "8750.00",
});

const states: Record<string, MenuResults | null> = {
  many: selectMenuResults(rows, NOW, departments),
  one: selectMenuResults(rows.slice(0, 1), NOW, departments),
  long: selectMenuResults([longTitle, ...rows.slice(1, 4)], NOW, departments),
  none: null,
};

/**
 * The header with the Results panel on fixture sales, for the screenshots: `?state=` is `many`
 * (six sales, one an ATG-run sale with no LAX price and one with no picture), `one`, `long` (a
 * long title) or `none` (no results yet, so Results stays a plain link). Gated like the other dev
 * pages: a production build answers 404 unless `COVER_FIXTURE_REVIEW=1`. A `.kit.tsx` page, so it
 * is a route only in dev and staff-kit builds and adds nothing to deploy and size builds.
 */
export default async function Page({
  searchParams,
}: { searchParams: Promise<{ state?: string }> }) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { state = "many" } = await searchParams;
  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      <SiteHeader nav={getMarketingMegaMenuSections()} menuResults={states[state] ?? null} />
      <main className="h-[900px]" />
    </div>
  );
}
