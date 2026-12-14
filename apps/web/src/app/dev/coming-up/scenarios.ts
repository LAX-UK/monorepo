import type { HomeComingUp, HomeComingUpRow } from "@/lib/home-sections/types";
import { saleFormatHomeLine } from "@auction/domain/sale-words";

/** One Coming up state on fixture data. */
export type ComingUpScenario = { id: string; label: string; comingUp: HomeComingUp };

const TITLES = [
  "Winter Evening Sale",
  "Modern & Contemporary",
  "Prints & Multiples",
  "Books, Manuscripts, Coins & Medals",
];

const WHEN = [
  ["Sun 13 Dec, 10:00 GMT", "2026-12-13T10:00:00.000Z"],
  ["Wed 16 Dec, 18:00 GMT", "2026-12-16T18:00:00.000Z"],
  ["Sat 19 Dec, 10:00 GMT", "2026-12-19T10:00:00.000Z"],
  ["Mon 4 Jan 2027, 05:00 GMT", "2027-01-04T05:00:00.000Z"],
] as const;

const COVER = {
  kind: "cover",
  src: "/demo/flow-field-no-7.jpg",
  focal: { x: 0.5, y: 0.5 },
  aspect: 1.5,
} as const;
const LOT = { kind: "lot", src: "/demo/lot-painting.svg", lotId: "fixture-lot" } as const;
const NONE = { kind: "none" } as const;

function sale(n: number, over: Partial<HomeComingUpRow> = {}): HomeComingUpRow {
  const [when, startsAt] = WHEN[n - 1] ?? WHEN[0];
  return {
    id: `sale-${n}`,
    href: `/sales/fixture-sale-${n}`,
    title: TITLES[n - 1] ?? "Sale",
    when,
    startsAt,
    meta: `${saleFormatHomeLine("hybrid")} · 6 lots`,
    picture: COVER,
    time: null,
    consign: null,
    ...over,
  };
}

const SEE_ALL = { href: "/sales", label: "Auction calendar" };

function section(rows: HomeComingUpRow[]): HomeComingUp {
  return { rows, seeAll: SEE_ALL };
}

/**
 * Every Coming up state the design proves, on fixture data. `now` anchors the final-hour clock,
 * which counts down to a real instant.
 */
export function comingUpScenarios(now: Date): ComingUpScenario[] {
  const inFinalHour = new Date(now.getTime() + 42 * 60_000 + 9_000).toISOString();
  return [
    {
      id: "1",
      label: "One sale",
      comingUp: section([sale(1, { time: { text: "Opens in 2 days 3 hours" } })]),
    },
    {
      id: "2",
      label: "Two sales",
      comingUp: section([sale(1, { time: { text: "Opens in 2 days 3 hours" } }), sale(2)]),
    },
    {
      id: "3",
      label: "Three sales",
      comingUp: section([sale(1), sale(2, { picture: LOT }), sale(3, { picture: NONE })]),
    },
    {
      id: "4",
      label: "Four sales, a cover, a lead lot, no picture, another year",
      comingUp: section([
        sale(1, { time: { text: "Opens in 2 days 3 hours" } }),
        sale(2, { picture: LOT }),
        sale(3, { picture: NONE }),
        sale(4, { meta: "Online · 12 lots" }),
      ]),
    },
    {
      id: "long-title",
      label: "A long title",
      comingUp: section([
        sale(1, {
          title:
            "The Collection of a Distinguished London Family: Post-War and Contemporary Art, Editions and Works on Paper",
        }),
        sale(4),
      ]),
    },
    {
      id: "clock",
      label: "Final hour, start passed",
      comingUp: section([
        sale(1, {
          time: {
            text: "Opens in 42:09",
            tick: { endsAt: inFinalHour, template: "Opens in {time}" },
          },
        }),
        sale(2, { time: { text: "Opening now" } }),
      ]),
    },
    {
      id: "atg",
      label: "Run on the partner platform: no clock",
      comingUp: section([sale(1, { meta: "Online · 151 lots" }), sale(2)]),
    },
    {
      id: "consign",
      label: "Before its catalogue",
      comingUp: section([
        sale(1, {
          picture: NONE,
          meta: "Online · consignments close 9 Jan 2027",
          consign: { href: "/sell", label: "Consign a work" },
        }),
        sale(2, { time: { text: "Opens in 3 days" } }),
      ]),
    },
  ];
}
