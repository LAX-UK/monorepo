import { CatalogLotGridView } from "@/components/marketing/catalog-lot-views";
import { SaleAnchorTabs } from "@/components/marketing/sale-anchor-tabs";
import { SearchCategoryChips } from "@/components/marketing/search-category-chips";
import { SearchStatusChips } from "@/components/marketing/search-status-chips";
import { SellClosingCta } from "@/components/marketing/sell/sell-closing-cta";
import { SellCoverTitle } from "@/components/marketing/sell/sell-cover-title";
import { SaleroomHero } from "@/components/sections/saleroom/saleroom-hero";
import { saleroomHeroFixture } from "@/components/sections/saleroom/saleroom-hero.fixture";
import { SalesBrowseView } from "@/components/sections/sales/sales-browse-view";
import { buildSalesBrowsePageVM } from "@/lib/marketing/sales-browse-page.vm";
import type { CalendarSalesUrlState } from "@/lib/marketing/sales-calendar-params";
import { calendarSaleRow } from "@/lib/marketing/sales-calendar.fixtures";
import { MARKETING_PAGE_SHELL } from "@auction/branding";
import type { CatalogLotVM, Category } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { cn } from "@auction/ui/lib/utils";
import { createRoot } from "react-dom/client";

const swatch = (hue: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='800' height='1000'><rect width='800' height='1000' fill='hsl(${hue} 22% 62%)'/><rect x='140' y='160' width='520' height='680' fill='hsl(${hue} 25% 82%)'/></svg>`,
  )}`;

const DEPARTMENTS = [
  "Paintings",
  "Prints and editions",
  "Photographs",
  "Sculpture",
  "Works on paper",
  "Watches and clocks",
  "Motor cars",
  "Furniture and design",
  "Jewellery",
  "Silver",
  "Ceramics and glass",
  "Books and manuscripts",
  "Rugs and textiles",
  "Wine and spirits",
  "Toys and games",
];
const categories = DEPARTMENTS.map((name, i) => ({
  id: `c${i}`,
  name,
  slug: name.toLowerCase().replace(/\W+/g, "-"),
})) as unknown as Category[];

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-page-bg pb-12 pt-6 dark:bg-background">{children}</div>;
}

function SearchChips() {
  return (
    <Frame>
      <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col gap-4")}>
        <h1 className="font-headline text-3xl font-semibold text-on-surface">Search lots</h1>
        <SearchCategoryChips
          categories={categories}
          categoryId="c1"
          trimmed="landscape"
          sort="endingAsc"
          view="grid"
        />
        <SearchStatusChips trimmed="landscape" sort="endingAsc" view="grid" status="active" />
        <p className="text-sm text-on-surface-variant">
          A row that fits (the status chips, on a laptop) shows no fade and no arrows.
        </p>
      </div>
    </Frame>
  );
}

const lot = (n: number, saleId: string, title: string, medium: string, price: string) =>
  ({
    id: `lot-${n}`,
    title,
    lotNumber: n,
    slug: `lot-${n}`,
    images: [swatch(30 + n * 40)],
    imageAlts: [title],
    status: "active",
    startTime: null,
    endTime: new Date(Date.now() + 3 * 864e5).toISOString(),
    sellerId: "seller-x",
    medium,
    saleId,
    currency: "GBP",
    startingPrice: price,
    currentPrice: price,
  }) as unknown as CatalogLotVM;

const LOTS = [
  lot(12, "s1", "Harbour at Dusk", "Oil on board", "1200.00"),
  lot(7, "s1", "Study of a Reclining Figure", "Charcoal on paper", "450.00"),
  lot(31, "s2", "Winter Orchard", "Lithograph, signed", "320.00"),
  lot(4, "s2", "The Long Gallery, Spring", "Oil on canvas", "2600.00"),
  lot(18, "s3", "Quiet Interior with Blue Chair", "Gouache", "800.00"),
  lot(22, "s3", "Estuary, Low Tide", "Watercolour", "540.00"),
];
const SALE_LINES = {
  s1: { title: "Modern British Art", date: "9–16 Apr 2026" },
  s2: { title: "Prints and Editions", date: "29 Oct – 3 Nov 2026" },
  s3: { title: "Works on Paper, Winter Sale", date: "3–9 Dec 2026" },
};

function SearchResults({ withSales }: { withSales: boolean }) {
  return (
    <Frame>
      <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col gap-6")}>
        <h1 className="font-headline text-3xl font-semibold text-on-surface">6 lots</h1>
        <CatalogLotGridView
          lots={LOTS}
          currentUserId={null}
          isAuthenticated={false}
          watchedLotIds={[]}
          loginNextPath="/search"
          canParticipate
          {...(withSales ? { saleLines: SALE_LINES } : {})}
        />
      </div>
    </Frame>
  );
}

const state = (o: Partial<CalendarSalesUrlState> = {}): CalendarSalesUrlState => ({
  tab: "live",
  deliveryMode: "all",
  location: "all",
  sort: "startAsc",
  view: "grid",
  ...o,
});
const named = (id: string, title: string, status: "scheduled" | "active" | "ended") => {
  const row = calendarSaleRow(id, status);
  return { ...row, sale: { ...row.sale, title } };
};

function Sales({ kind }: { kind: "list" | "empty" | "error" }) {
  const live = [
    named("l1", "Modern British Art", "active"),
    named("l2", "Prints and Editions", "active"),
  ];
  const upcoming = [named("u1", "Design and Furniture", "scheduled")];
  const pinned = [...live, ...upcoming];
  const vm = buildSalesBrowsePageVM({
    session: null,
    calendarState: state(),
    overview: kind === "list" ? { live, upcoming } : { live: [], upcoming: [], results: [] },
    categories: [],
    calendarView: "list",
    loadFailed: kind === "error",
    saleRows: kind === "list" ? live : [],
    featuredRows: kind === "list" ? pinned : [],
    filteredSales: kind === "list" ? live : [],
    calendarPage: 1,
    calendarHasMore: false,
    now: new Date(),
  });
  return <SalesBrowseView vm={vm} crumbText="{}" listLdText={null} />;
}

function SaleHero() {
  return (
    <div className="bg-page-bg pb-12 pt-[var(--header-height)] dark:bg-background">
      <SaleroomHero
        hero={{
          ...saleroomHeroFixture,
          coverImage: swatch(200),
          isLive: false,
          status: "scheduled",
          liveLotsCount: 0,
          startTime: "2027-03-12T12:00:00.000Z",
          endTime: "2027-03-14T18:00:00.000Z",
          startEndLabel: "12–14 March 2027",
          dateLine: "12–14 March 2027",
        }}
        toolbar={null}
        actions={
          <ButtonLink href="#" variant="primary">
            Register to bid
          </ButtonLink>
        }
        backHref="/sales"
      />
      <SaleAnchorTabs
        tabs={[
          { id: "catalog", label: "Catalogue" },
          { id: "overview", label: "Overview" },
        ]}
      />
      <section
        id="catalog"
        className={cn(MARKETING_PAGE_SHELL, "pb-0 pt-[var(--section-spacing-tight)]")}
      >
        <h2 data-first-section className="font-headline text-2xl font-semibold text-on-surface">
          Catalogue
        </h2>
        <p className="mt-2 text-sm text-on-surface-variant">The first section under the hero.</p>
      </section>
    </div>
  );
}

const cover = { look: "plain" } as never;
function SellHero() {
  return (
    <div className="bg-page-bg pt-[var(--header-height)] dark:bg-background">
      <SellCoverTitle
        title="Sell with lax bid"
        lead="Free valuations from our specialists, and no obligation to sell."
        trail={[
          { label: "Home", href: "/" },
          { label: "Sell", current: true },
        ]}
        cover={cover}
        source="sell_hero"
      />
    </div>
  );
}
function SellClosing() {
  return (
    <Frame>
      <div className={MARKETING_PAGE_SHELL}>
        <SellClosingCta source="sell_closing" />
      </div>
    </Frame>
  );
}

const SCENARIOS: Record<string, () => React.ReactElement> = {
  "search-chips": () => <SearchChips />,
  "search-chips-scrolled": () => <SearchChips />,
  "search-results": () => <SearchResults withSales />,
  "search-results-no-sale-known": () => <SearchResults withSales={false} />,
  "sales-list": () => <Sales kind="list" />,
  "sales-empty": () => <Sales kind="empty" />,
  "sales-error": () => <Sales kind="error" />,
  "sale-hero": () => <SaleHero />,
  "sell-hero": () => <SellHero />,
  "sell-closing": () => <SellClosing />,
};

(globalThis as unknown as { mount: (id: string, el: HTMLElement) => void }).mount = (id, el) => {
  const scenario = SCENARIOS[id];
  if (!scenario) throw new Error(`no scenario ${id}`);
  createRoot(el).render(scenario());
};
(globalThis as unknown as { SCENARIO_IDS: string[] }).SCENARIO_IDS = Object.keys(SCENARIOS);
