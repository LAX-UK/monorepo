import { SiteHeader } from "@/components/layout/site-header";
import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import {
  type MenuAuctions,
  type MenuDepartmentLookup,
  selectMenuAuctions,
} from "@/lib/marketing/menu-auctions";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import type { Sale } from "@auction/types";
import { notFound } from "next/navigation";

const NOW = new Date("2026-12-15T09:00:00.000Z");
const at = (iso: string) => new Date(iso);
const img = (n: string) => `/demo/home-lighthouse/fixture-${n}.jpg`;

const departments: MenuDepartmentLookup = new Map([
  ["c-art", "Paintings"],
  ["c-watch", "Watches & clocks"],
  ["c-print", "Prints"],
  ["c-wine", "Wine"],
  ["c-jewel", "Jewellery"],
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
  start: string;
  end: string;
  status: Sale["status"];
  /** "cover" draws staff's cover, "lot" a lot whole on the mat, none the hatch. */
  picture?: { cover: string } | { lot: string };
};

/** A sale list row run through the same composer the header uses, so wording is the real wording. */
function row(spec: Spec): SaleListRow {
  const pic = spec.picture;
  const sale = hangSale({
    id: spec.id,
    title: spec.title,
    status: spec.status,
    categoryIds: [spec.category],
    startTime: at(spec.start),
    endTime: at(spec.end),
    ...(pic && "cover" in pic ? { coverSlotAssets: coverAsset(pic.cover) } : {}),
  });
  const lots =
    pic && "lot" in pic
      ? [hangLot({ id: `${spec.id}-lot`, saleId: spec.id, images: [img(pic.lot)] })]
      : [];
  return saleListRow(sale, lots);
}

const ended = (spec: Spec, top: string): SaleListRow => ({
  ...row(spec),
  resultsSummary: {
    state: "final",
    lotCount: 50,
    soldCount: 42,
    currency: "GBP",
    totalWithPremium: "50000.00",
    topLot: { lotId: `${spec.id}-top`, priceWithPremium: top },
    topLots: [],
    soldAtLaxAuctions: true,
    endedAt: spec.end,
  },
});

const liveRows = [
  row({
    id: "l1",
    title: "Watches and Clocks",
    category: "c-watch",
    status: "active",
    start: "2026-12-10T10:00:00Z",
    end: "2026-12-15T18:00:00Z",
    picture: { cover: "b" },
  }),
  row({
    id: "l2",
    title: "Modern and Post-War Prints",
    category: "c-print",
    status: "active",
    start: "2026-12-12T10:00:00Z",
    end: "2026-12-19T18:00:00Z",
    picture: { cover: "c" },
  }),
];
const comingRows = [
  row({
    id: "c1",
    title: "Old Masters and British Pictures",
    category: "c-art",
    status: "scheduled",
    start: "2026-12-19T11:00:00Z",
    end: "2026-12-21T18:00:00Z",
    picture: { cover: "a" },
  }),
  row({
    id: "c2",
    title: "Fine Wine and Spirits",
    category: "c-wine",
    status: "scheduled",
    start: "2026-12-23T10:00:00Z",
    end: "2026-12-30T18:00:00Z",
    picture: { lot: "d" },
  }),
  row({
    id: "c3",
    title: "Jewellery and Silver",
    category: "c-jewel",
    status: "scheduled",
    start: "2026-12-28T11:00:00Z",
    end: "2027-01-05T18:00:00Z",
    picture: { cover: "e" },
  }),
  row({
    id: "c4",
    title: "Contemporary Art",
    category: "c-art",
    status: "scheduled",
    start: "2027-01-13T14:00:00Z",
    end: "2027-01-20T18:00:00Z",
  }),
];
const resultRows = [
  ended(
    {
      id: "r1",
      title: "Autumn Furniture Sale",
      category: "c-furn",
      status: "ended",
      start: "2026-12-04T10:00:00Z",
      end: "2026-12-08T18:00:00Z",
      picture: { cover: "c" },
    },
    "8750.00",
  ),
  ended(
    {
      id: "r2",
      title: "Rare Books and Manuscripts",
      category: "c-book",
      status: "ended",
      start: "2026-11-30T10:00:00Z",
      end: "2026-12-03T18:00:00Z",
      picture: { cover: "e" },
    },
    "3200.00",
  ),
  ended(
    {
      id: "r3",
      title: "Classic Motor Cars",
      category: "c-car",
      status: "ended",
      start: "2026-11-24T10:00:00Z",
      end: "2026-11-28T18:00:00Z",
      picture: { lot: "d" },
    },
    "41500.00",
  ),
];

const states: Record<string, MenuAuctions | null> = {
  mixed: selectMenuAuctions([...liveRows, ...comingRows], NOW, departments),
  "coming-up": selectMenuAuctions(comingRows, NOW, departments),
  results: selectMenuAuctions(resultRows, NOW, departments),
  before: null,
};

/**
 * The header with the Auctions panel on fixture sales, for the screenshots: `?state=` is `mixed`
 * (live and coming up), `coming-up`, `results` or `before` (no tiles, today's plain list). Gated
 * like the other dev pages: a production build answers 404 unless `COVER_FIXTURE_REVIEW=1`.
 * A `.kit.tsx` page, so it is a route only in dev and staff-kit builds: deploy and size builds
 * have no such entry, whose header client components would otherwise regroup the shared chunks
 * every page with the header loads.
 */
export default async function Page({
  searchParams,
}: { searchParams: Promise<{ state?: string }> }) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { state = "mixed" } = await searchParams;
  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      <SiteHeader nav={getMarketingMegaMenuSections()} menuAuctions={states[state] ?? null} />
      <main className="h-[900px]" />
    </div>
  );
}
