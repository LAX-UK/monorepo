import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type { Category, Lot, Sale } from "@auction/types";

// Made-up sales and lots: invented titles, generated pictures. Nothing here is real data.

export type Scenario = {
  now: Date;
  rows: SaleListRow[];
  lotsBySale: Record<string, Lot[]>;
  categories: Category[];
  salesFail?: boolean;
};

const picture = (seed: number, label: string): string => {
  const hue = (seed * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 240 300"><rect width="240" height="300" fill="hsl(${hue} 22% 82%)"/><circle cx="${90 + (seed % 5) * 14}" cy="130" r="62" fill="hsl(${(hue + 30) % 360} 30% 58%)"/><rect x="40" y="200" width="160" height="40" fill="hsl(${(hue + 200) % 360} 24% 38%)"/><title>${label}</title></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const category = (slug: string): Category => ({
  id: `id-${slug}`,
  name: slug,
  slug,
  description: null,
  archived: false,
  sortOrder: 0,
  parentId: null,
  heroImageKey: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const TITLES: Record<string, string[]> = {
  paintings: [
    "Harbour at First Light",
    "Study of a Reclining Figure",
    "Winter Orchard",
    "The Blue Door",
  ],
  "watches-clocks": ["Steel chronograph, 1962", "Gold pocket watch", "Bracket clock, c. 1780"],
  "motor-cars": ["1958 roadster, matching numbers", "Open tourer, 1931"],
  jewellery: ["Sapphire and diamond ring", "Pearl rope necklace"],
};
const DEPT_CYCLE = ["paintings", "watches-clocks", "motor-cars", "jewellery"];

function lots(
  saleId: string,
  count: number,
  status: Lot["status"] = "active",
  dept = DEPT_CYCLE,
): Lot[] {
  return Array.from({ length: count }, (_, i) => {
    const slug = dept[i % dept.length] as string;
    const titles = TITLES[slug] ?? ["Untitled"];
    const image = picture(i + saleId.length * 7, "");
    return hangLot({
      id: `${saleId}-${i + 1}`,
      saleId,
      status,
      lotNumber: i + 1,
      title: titles[Math.floor(i / dept.length) % titles.length] as string,
      images: [image],
      imageAssets: [{ src: image, width: 1200, height: 1500 }],
      categoryId: `id-${slug}`,
      categoryIds: [`id-${slug}`],
      currentPrice: String(1000 + (count - i) * 250),
      hasWinner: status === "ended" ? true : undefined,
    });
  });
}

const NOW = new Date("2026-12-23T14:32:00.000Z");
const day = 86_400_000;
const at = (offset: number) => new Date(NOW.getTime() + offset * day);

const sale = (id: string, title: string, over: Partial<Sale>): Sale =>
  hangSale({ id, title, ...over });

const cover = (src: string, lotId?: string): Sale["coverSlotAssets"] => ({
  default: {
    src,
    width: 1600,
    height: 900,
    focal: { x: 0.5, y: 0.5 },
    zoom: 1,
    alt: "Cover",
    side: "left",
    analysisStatus: "pending",
    colours: null,
    scrim: {},
    ...(lotId ? { lotId } : {}),
  },
});

const categories = DEPARTMENTS.map((d) => category(d.slug));

function strip(rows: SaleListRow[], by: Record<string, Lot[]>): Scenario["lotsBySale"] {
  return Object.fromEntries(rows.map((row) => [row.sale.id, by[row.sale.id] ?? []]));
}

function live(): Scenario {
  const winter = lots("winter", 24).map((lot, i) =>
    // Featured #3 has no photograph: the page skips it and the preview says so.
    lot.id === "winter-7" ? { ...lot, images: [], imageAssets: [] } : { ...lot, lotNumber: i + 1 },
  );
  const rows = [
    saleListRow(
      sale("winter", "Winter Evening", {
        status: "active",
        startTime: at(-2),
        endTime: at(0.3),
        homePinOrder: 1,
        featuredLotIds: ["winter-12", "winter-2", "winter-7"],
      }),
      [],
      24,
    ),
    saleListRow(
      sale("watches", "Watches & Jewellery", {
        status: "active",
        startTime: at(-3),
        endTime: at(1.2),
        // "watches-99" is not on the public page (removed or not published).
        featuredLotIds: ["watches-2", "watches-99"],
      }),
      [],
      18,
    ),
    saleListRow(
      sale("cars", "Motor Cars", { status: "active", startTime: at(-1), endTime: at(2.4) }),
      [],
      14,
    ),
    saleListRow(
      sale("prints", "Contemporary Prints", {
        status: "active",
        startTime: at(-1),
        endTime: at(3.1),
        featuredLotIds: ["prints-2"],
      }),
      [],
      12,
    ),
    saleListRow(
      sale("ceramics", "Studio Ceramics", {
        status: "active",
        startTime: at(-1),
        endTime: at(3.8),
        featuredLotIds: ["ceramics-3"],
      }),
      [],
      12,
    ),
    saleListRow(
      sale("spring", "Spring Modern British", {
        status: "scheduled",
        startTime: at(20),
        endTime: at(21),
        coverSlotAssets: cover(picture(3, "cover")),
      }),
      [],
      9,
    ),
    saleListRow(
      sale("masters", "Old Master Paintings", {
        status: "scheduled",
        startTime: at(41),
        endTime: at(42),
        featuredLotIds: ["masters-3"],
      }),
      [],
      12,
    ),
  ];
  return {
    now: NOW,
    rows,
    categories,
    lotsBySale: strip(rows, {
      winter,
      watches: lots("watches", 18),
      cars: lots("cars", 14, "active", ["motor-cars", "paintings"]),
      prints: lots("prints", 12, "active", ["paintings"]),
      ceramics: lots("ceramics", 12, "active", ["jewellery", "paintings"]),
      spring: lots("spring", 9, "scheduled", ["paintings"]),
      masters: lots("masters", 12, "scheduled", ["paintings"]),
    }),
  };
}

function upcoming(): Scenario {
  const rows = [
    saleListRow(
      sale("spring", "Spring Modern British", {
        status: "scheduled",
        startTime: at(9),
        endTime: at(10),
        homePinOrder: 1,
        featuredLotIds: ["spring-4", "spring-9", "spring-11"],
        coverSlotAssets: cover(picture(3, "cover"), "spring-4"),
      }),
      [],
      30,
    ),
    saleListRow(
      sale("masters", "Old Master Paintings", {
        status: "scheduled",
        startTime: at(24),
        endTime: at(25),
      }),
      [],
      16,
    ),
    saleListRow(
      sale("cars", "Motor Cars", {
        status: "scheduled",
        startTime: at(40),
        endTime: at(41),
        coverSlotAssets: cover(picture(8, "cover")),
      }),
      [],
      12,
    ),
  ];
  return {
    now: NOW,
    rows,
    categories,
    lotsBySale: strip(rows, {
      spring: lots("spring", 30, "scheduled"),
      masters: lots("masters", 16, "scheduled", ["paintings"]),
      cars: lots("cars", 12, "scheduled", ["motor-cars", "watches-clocks"]),
    }),
  };
}

/** Only an ended sale from over a year ago: nothing for the lot sections to show. */
function between(): Scenario {
  const row: SaleListRow = {
    ...saleListRow(
      sale("old", "Autumn Modern Art", {
        status: "ended",
        startTime: at(-420),
        endTime: at(-419),
      }),
      [],
      20,
    ),
    resultsSummary: {
      state: "final",
      lotCount: 20,
      soldCount: 18,
      currency: "GBP",
      totalWithPremium: "100000.00",
      topLot: null,
      topLots: [],
      soldAtLaxAuctions: false,
      endedAt: at(-419).toISOString(),
    },
  };
  return { now: NOW, rows: [row], categories, lotsBySale: { old: lots("old", 20, "ended") } };
}

function unread(): Scenario {
  return { now: NOW, rows: [], categories, lotsBySale: {}, salesFail: true };
}

const scenarios: Record<string, () => Scenario> = { live, upcoming, between, unread };
let current: Scenario = live();
export function useScenario(name: string): Scenario {
  current = (scenarios[name] as () => Scenario)();
  return current;
}
export const currentScenario = (): Scenario => current;
export const scenarioNames = Object.keys(scenarios);
