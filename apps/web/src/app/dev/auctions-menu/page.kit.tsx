import { SiteHeader } from "@/components/layout/site-header";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import type { MenuAuctionTile, MenuAuctions } from "@/lib/marketing/menu-auctions";
import { notFound } from "next/navigation";

const img = (n: string) => `/demo/home-lighthouse/fixture-${n}.jpg`;
const t = (o: Partial<MenuAuctionTile> & { id: string; title: string }): MenuAuctionTile => ({
  href: `/sales/fixture/${o.id}`,
  picture: { kind: "cover", src: img("a"), focal: { x: 0.5, y: 0.5 } },
  isLive: false,
  line1: "Opens Sat 19 Dec, 11:00 GMT",
  line2: "Paintings · Online",
  ...o,
});
const cover = (n: string) => ({ kind: "cover" as const, src: img(n), focal: { x: 0.5, y: 0.4 } });
const live = [
  t({
    id: "l1",
    title: "Watches and Clocks",
    isLive: true,
    picture: cover("b"),
    line1: "Closes today, 18:00 GMT",
    line2: "Watches & clocks · Online",
  }),
  t({
    id: "l2",
    title: "Modern and Post-War Prints",
    isLive: true,
    picture: cover("c"),
    line1: "Closes Sat 19 Dec, 18:00 GMT",
    line2: "Prints · Online",
  }),
];
const coming = [
  t({ id: "c1", title: "Old Masters and British Pictures", picture: cover("a") }),
  t({
    id: "c2",
    title: "Fine Wine and Spirits",
    picture: { kind: "work", src: img("d") },
    line1: "Wed 23 Dec, 10:00 GMT",
    line2: "Wine · Online",
  }),
  t({
    id: "c3",
    title: "Jewellery and Silver",
    picture: cover("e"),
    line1: "Sat 9 Jan, 11:00 GMT",
    line2: "Jewellery · Online",
  }),
  t({
    id: "c4",
    title: "Contemporary Art",
    picture: { kind: "none", src: null },
    line1: "Wed 13 Jan, 14:00 GMT",
    line2: "Paintings · Online",
  }),
];
const results = [
  t({
    id: "r1",
    title: "Autumn Furniture Sale",
    picture: cover("c"),
    line1: "Closed Tue 8 Dec",
    line2: "Furniture · Online",
  }),
  t({
    id: "r2",
    title: "Rare Books and Manuscripts",
    picture: cover("e"),
    line1: "Closed Thu 3 Dec",
    line2: "Books · Online",
  }),
  t({
    id: "r3",
    title: "Classic Motor Cars",
    picture: cover("d"),
    line1: "Closed Sat 28 Nov",
    line2: "Motor cars · Online",
  }),
];
const states: Record<string, MenuAuctions | null> = {
  mixed: { kind: "mixed", tiles: [...live, ...coming].slice(0, 6) },
  "coming-up": { kind: "coming-up", tiles: coming },
  results: { kind: "results", tiles: results },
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
