import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type {
  Category,
  Lot,
  PressArchiveEntry,
  PublicArtistDirectoryRow,
  Sale,
} from "@auction/types";

/*
 * Made-up sales, lots, artists and pictures for the screenshots. Nothing here is real data: the
 * titles and names are invented, and every picture is a generated SVG.
 */

export const NOW = new Date("2026-11-24T12:00:00.000Z");
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const daysAhead = (n: number) => new Date(NOW.getTime() + n * DAY);

export type Scenario = {
  rows: SaleListRow[];
  lotsBySale: Record<string, Lot[]>;
  categories: Category[];
  artists: PublicArtistDirectoryRow[];
  press: PressArchiveEntry[];
  artistNames: Record<string, string>;
};

let current: Scenario | null = null;
export const currentScenario = (): Scenario => {
  if (!current) throw new Error("No scenario chosen");
  return current;
};
export function chooseScenario(name: string): void {
  const build = SCENARIOS[name];
  if (!build) throw new Error(`Unknown scenario ${name}`);
  current = build();
}

// ---- pictures: a generated SVG per seed, in portrait, landscape or square ----------------------

const PALETTES = [
  ["#2f4858", "#e9c46a", "#f4a261"],
  ["#264653", "#2a9d8f", "#e9c46a"],
  ["#6d597a", "#b56576", "#eaac8b"],
  ["#355070", "#6d597a", "#e56b6f"],
  ["#4a4e69", "#9a8c98", "#f2e9e4"],
  ["#582f0e", "#b08968", "#ede0d4"],
  ["#1b4332", "#52b788", "#d8f3dc"],
  ["#3d405b", "#e07a5f", "#f2cc8f"],
] as const;

export function picture(seed: number, shape: "portrait" | "landscape" | "square" = "portrait") {
  const [w, h] =
    shape === "portrait" ? [800, 1000] : shape === "landscape" ? [1200, 900] : [900, 900];
  const [a, b, c] = PALETTES[seed % PALETTES.length] as readonly [string, string, string];
  const cx = 200 + ((seed * 137) % (w - 400));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${a}"/><circle cx="${cx}" cy="${h * 0.38}" r="${h * 0.22}" fill="${b}"/><rect x="0" y="${h * 0.66}" width="${w}" height="${h * 0.34}" fill="${c}"/><rect x="${w * 0.12}" y="${h * 0.5}" width="${w * 0.22}" height="${h * 0.3}" fill="${b}" opacity="0.8"/></svg>`;
  return { src: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, width: w, height: h };
}

// ---- departments, artists, categories ---------------------------------------------------------

const ARTISTS = [
  "Elise Marlowe",
  "Tobias Wren",
  "Ines Calloway",
  "Rafael Oyelaran",
  "Mina Hartley",
  "Anselm Rook",
  "Dora Whitcombe",
  "Jonas Pell",
] as const;
const artistId = (i: number) => `artist-${i % ARTISTS.length}`;
const artistNames: Record<string, string> = Object.fromEntries(
  ARTISTS.map((name, i) => [artistId(i), name]),
);

const SHAPES = ["portrait", "landscape", "square"] as const;

/** Departments with a staff picture; the others only show a tile when a lot supplies one. */
const STAFF_PICTURES = new Set([
  "paintings",
  "sculpture",
  "photography",
  "watches-clocks",
  "drawings",
  "fine-prints",
]);

function categories(): Category[] {
  return [
    ...DEPARTMENTS.map((d, i) => ({
      id: `id-${d.slug}`,
      name: d.label,
      slug: d.slug,
      description: null,
      archived: false,
      sortOrder: i,
      parentId: null,
      heroImageKey: STAFF_PICTURES.has(d.slug) ? picture(i + 3, "landscape").src : null,
      createdAt: NOW,
      updatedAt: NOW,
    })),
    ...["oil-on-canvas", "works-on-paper"].map((slug, i) => ({
      id: `id-${slug}`,
      name: slug,
      slug,
      description: null,
      archived: false,
      sortOrder: 20 + i,
      parentId: null,
      heroImageKey: null,
      createdAt: NOW,
      updatedAt: NOW,
    })),
  ];
}

// ---- lots and sales ---------------------------------------------------------------------------

type SaleSpec = {
  id: string;
  title: string;
  endedDaysAgo: number;
  lots: number;
  /** Lots that sold; the rest closed unsold. */
  sold: number;
  /** The slugs the sale's lots cycle through, in order; a painting also sits in a style category. */
  departments: readonly string[];
  /** How dear the sale's lots are, against the dearest sale. */
  scale?: number;
};

/** What a department's lots are called and how dear they are, against a painting. */
const KINDS: Record<string, { noun: string; price: number }> = {
  paintings: { noun: "Oil on canvas", price: 1 },
  "watches-clocks": { noun: "Chronograph", price: 0.5 },
  sculpture: { noun: "Bronze figure", price: 0.35 },
  photography: { noun: "Gelatin silver print", price: 0.12 },
  "motor-cars": { noun: "Roadster", price: 0.9 },
  drawings: { noun: "Ink study", price: 0.18 },
  "fine-prints": { noun: "Lithograph", price: 0.08 },
  "design-decorative-arts": { noun: "Lounge chair", price: 0.3 },
};

function endedSale(spec: SaleSpec): { row: SaleListRow; lots: Lot[] } {
  const end = daysAgo(spec.endedDaysAgo);
  const sale: Sale = hangSale({
    id: spec.id,
    title: spec.title,
    status: "ended",
    startTime: new Date(end.getTime() - 3 * DAY),
    endTime: end,
  });
  // The lots are catalogued in lot order, and the dearest are the earliest-catalogued: a sale over
  // 100 lots has its top prices among the oldest, which the page must still find.
  const lots = Array.from({ length: spec.lots }, (_, i) => {
    const slug = spec.departments[i % spec.departments.length] as string;
    const pic = picture(i + spec.title.length, SHAPES[i % 3]);
    const sold = i < spec.sold;
    const kind = KINDS[slug] ?? { noun: "Work", price: 0.2 };
    const price = 60_000 * kind.price * (spec.scale ?? 1) * (1 - ((i * 7) % 30) / 40);
    return hangLot({
      id: `${spec.id}-${i + 1}`,
      saleId: spec.id,
      lotNumber: i + 1,
      title: `${kind.noun}, ${1890 + ((i * 37 + spec.title.length * 11) % 120)}`,
      images: [pic.src],
      imageAssets: [pic],
      artistId: artistId(i + spec.title.length),
      status: "ended",
      winnerId: sold ? "buyer" : null,
      currentPrice: String(Math.max(300, Math.round(price / 50) * 50)),
      categoryId: slug === "paintings" ? "id-oil-on-canvas" : `id-${slug}`,
      categoryIds: slug === "paintings" ? ["id-oil-on-canvas", "id-paintings"] : [`id-${slug}`],
      startTime: new Date(end.getTime() - 3 * DAY),
      endTime: end,
      createdAt: new Date(end.getTime() - 40 * DAY + i * 60_000),
    });
  });
  const total = lots.slice(0, spec.sold).reduce((n, lot) => n + Number(lot.currentPrice), 0);
  const top = lots[0] as Lot;
  const row: SaleListRow = {
    ...saleListRow(sale, [], spec.lots),
    resultsSummary: {
      state: "final",
      lotCount: spec.lots,
      soldCount: spec.sold,
      currency: "GBP",
      totalWithPremium: String(Math.round(total * 1.25)),
      topLot: {
        lotId: top.id,
        priceWithPremium: String(Math.round(Number(top.currentPrice) * 1.25)),
      },
      endedAt: end.toISOString(),
    },
  };
  return { row, lots };
}

function upcomingSale(id: string, title: string, startsInDays: number, lots: number) {
  const start = daysAhead(startsInDays);
  const sale = hangSale({
    id,
    title,
    status: "scheduled",
    startTime: start,
    endTime: new Date(start.getTime() + 2 * DAY),
    previewStartTime: daysAgo(2),
    coverImages: [picture(startsInDays, "landscape").src],
  });
  const slugs = ["paintings", "sculpture", "photography", "watches-clocks", "drawings"];
  const items = Array.from({ length: lots }, (_, i) => {
    const slug = slugs[i % slugs.length] as string;
    const pic = picture(i + startsInDays, SHAPES[i % 3]);
    return hangLot({
      id: `${id}-${i + 1}`,
      saleId: id,
      lotNumber: i + 1,
      title: `${["Quay", "Orchard", "Studio", "Bather", "Mill", "Terrace"][i % 6]} study ${i + 1}`,
      images: [pic.src],
      imageAssets: [pic],
      artistId: artistId(i),
      status: "scheduled",
      currentPrice: "0.00",
      startingPrice: String(500 + i * 120),
      categoryId: `id-${slug}`,
      categoryIds: [`id-${slug}`],
      startTime: start,
      endTime: new Date(start.getTime() + 2 * DAY),
      createdAt: new Date(start.getTime() - 20 * DAY + i * 60_000),
    });
  });
  return { row: saleListRow(sale, items.slice(0, 4), lots), lots: items };
}

const MIXED = [
  "paintings",
  "watches-clocks",
  "sculpture",
  "photography",
  "motor-cars",
  "drawings",
  "fine-prints",
  "paintings",
] as const;

function artists(): PublicArtistDirectoryRow[] {
  return ARTISTS.map((name, i) => ({
    id: artistId(i),
    displayName: name,
    slug: name.toLowerCase().replace(/ /g, "-"),
    portraitUrl: i === 3 ? picture(i + 20, "portrait").src : null,
    heroImageUrl: null,
    shortBio: null,
    longBio: null,
    statement: null,
    nationality: ["British", "Irish", "Scottish", "Nigerian"][i % 4] ?? null,
    location: null,
    countryCode: null,
    birthYear: String(1950 + i * 7),
    deathYear: null,
    foundedYear: null,
    dissolvedYear: null,
    websiteUrl: null,
    socialLinks: {},
    attributes: {},
    featured: i < 4,
    verified: true,
    archived: false,
    ownerUserId: null,
    createdAt: NOW,
    updatedAt: NOW,
    lotCount: 6 + i,
    resultCount: 3 + i,
    workImageUrl: picture(i + 40, "landscape").src,
    // The fourth artist has no lot on sale and none sold: the card falls back to the portrait.
    featuredWorkImageUrl: i === 3 ? null : picture(i + 40, SHAPES[i % 3]).src,
  })) as PublicArtistDirectoryRow[];
}

function press(): PressArchiveEntry[] {
  return ["Arts Weekly", "The Studio Review", "Collector Quarterly"].map((outlet, i) => ({
    sale: {
      id: "autumn",
      title: "Autumn Modern British",
      status: "ended",
      deliveryMode: "online",
      endTime: daysAgo(96),
      updatedAt: NOW,
    },
    item: {
      url: `https://example.com/press/${i}`,
      headline: [
        "A record evening for modern British painting",
        "Why small sculpture is selling",
        "The quiet return of the photograph",
      ][i] as string,
      outletName: outlet,
      publishedAt: `2026-0${8 - i}-1${i}`,
    },
  }));
}

const base = (): Pick<Scenario, "categories" | "artists" | "press" | "artistNames"> => ({
  categories: categories(),
  artists: artists(),
  press: press(),
  artistNames,
});

function fromSales(parts: { row: SaleListRow; lots: Lot[] }[]): Scenario {
  return {
    ...base(),
    rows: parts.map((p) => p.row),
    lotsBySale: Object.fromEntries(parts.map((p) => [p.row.sale.id, p.lots])),
  };
}

const SALES: SaleSpec[] = [
  {
    id: "autumn",
    title: "Autumn Modern British",
    endedDaysAgo: 96,
    lots: 180,
    sold: 48,
    departments: MIXED,
  },
  {
    id: "summer",
    title: "Photographs and Prints",
    endedDaysAgo: 160,
    lots: 90,
    sold: 40,
    departments: ["photography", "fine-prints", "drawings", "paintings"],
  },
  {
    id: "spring",
    title: "Watches and Motor Cars",
    endedDaysAgo: 210,
    lots: 70,
    sold: 30,
    departments: ["watches-clocks", "motor-cars", "sculpture"],
  },
  {
    id: "winter",
    title: "Design and Decorative Arts",
    endedDaysAgo: 290,
    lots: 60,
    sold: 26,
    departments: ["design-decorative-arts", "sculpture", "paintings"],
  },
];

export const SCENARIOS: Record<string, () => Scenario> = {
  /** Between seasons with a year of results: Notable results shows two rows of four. */
  between: () => fromSales(SALES.map(endedSale)),
  /** Only one sale in the year, with 22 sold lots: the hang and the results band take 16, leaving six, so one row of four. */
  "between-few": () =>
    fromSales([
      endedSale({
        id: "only",
        title: "Autumn Modern British",
        endedDaysAgo: 96,
        lots: 40,
        sold: 22,
        departments: MIXED,
      }),
    ]),
  /** The only ended sale is over a year old: no results in 12 months, so no Notable results. */
  "between-none": () =>
    fromSales([
      endedSale({
        id: "old",
        title: "Autumn Modern British",
        endedDaysAgo: 420,
        lots: 40,
        sold: 22,
        departments: MIXED,
      }),
    ]),
  /** Three upcoming sales; the lead sale's catalogue is out, and a sale ended 40 days ago. */
  upcoming: () => {
    const next = upcomingSale("nov", "Modern and Contemporary", 9, 36);
    const second = upcomingSale("dec", "Watches and Jewellery", 20, 24);
    const third = upcomingSale("jan", "Prints and Multiples", 41, 18);
    const past = endedSale({
      id: "october",
      title: "Autumn Modern British",
      endedDaysAgo: 40,
      lots: 120,
      sold: 52,
      departments: MIXED,
    });
    return {
      ...base(),
      rows: [next.row, second.row, third.row, past.row],
      lotsBySale: { nov: next.lots, dec: second.lots, jan: third.lots, october: past.lots },
    };
  },
};
