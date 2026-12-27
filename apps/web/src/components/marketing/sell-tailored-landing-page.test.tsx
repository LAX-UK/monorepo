import { SellDepartmentView } from "@/components/marketing/sell-tailored-landing-page";
import { SellLandingView } from "@/components/marketing/sell/sell-landing-view";
import type { DepartmentEvidence } from "@/lib/departments/department-evidence";
import { SELL_FAQ_ITEMS } from "@/lib/marketing/sell-faq-items";
import { SELL_FEES_POINTS } from "@/lib/marketing/sell-landing";
import type { CoverTitleView } from "@/lib/sell-pages/sell-cover";
import { sellDepartmentTiles } from "@/lib/sell-pages/sell-tiles";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CorporatePage from "@/app/(marketing)/sell/corporate/page";
import EstatePage from "@/app/(marketing)/sell/estate/page";
import MotorCarsPage from "@/app/(marketing)/sell/motor-cars/page";
import PrintsPage from "@/app/(marketing)/sell/prints/page";
import WatchesPage from "@/app/(marketing)/sell/watches/page";
import type { Lot } from "@auction/types";
import type { ReactElement } from "react";

function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

type DepartmentProps = Omit<Parameters<typeof SellDepartmentView>[0], "evidence">;

/** The props each real department page hands to the template, read from the page module. */
function pageProps(page: () => ReactElement): DepartmentProps {
  return (page() as ReactElement<DepartmentProps>).props;
}

const DEPARTMENTS = [
  pageProps(EstatePage),
  pageProps(CorporatePage),
  pageProps(PrintsPage),
  pageProps(WatchesPage),
  pageProps(MotorCarsPage),
];

function work(id: string, title: string, images: string[] = ["a.jpg"]): Lot {
  return {
    id,
    title,
    status: "ended",
    currentPrice: "1000.00",
    startingPrice: "500.00",
    hasWinner: true,
    winnerId: null,
    images,
  } as unknown as Lot;
}

function evidence(over: Partial<DepartmentEvidence> = {}): DepartmentEvidence {
  return {
    categoryId: "c1",
    heroImageKey: null,
    soldHref: "/results",
    onSaleHref: "/auctions",
    sold: ["s1", "s2", "s3", "s4"].map((id, i) => ({ lot: work(id, `Sold work ${i + 1}`) })),
    onSale: [work("o1", "On sale work one")],
    deadline: { date: "1 December", saleTitle: "Winter Sale" },
    ...over,
  } as unknown as DepartmentEvidence;
}

const EXPECTED_CATEGORY: Record<string, string | undefined> = {
  "/sell/estate": undefined,
  "/sell/corporate": undefined,
  "/sell/prints": "fine-prints",
  "/sell/watches": "watches-clocks",
  "/sell/motor-cars": "motor-cars",
};

describe("department pages", () => {
  it("each real page passes the expected category (none for estate and corporate)", () => {
    for (const d of DEPARTMENTS) {
      expect(d.categorySlug, `${d.path} categorySlug`).toBe(EXPECTED_CATEGORY[d.path]);
    }
  });

  it("each real page passes its title, bullets and a way into the form", () => {
    expect(DEPARTMENTS.map((d) => d.path)).toEqual([
      "/sell/estate",
      "/sell/corporate",
      "/sell/prints",
      "/sell/watches",
      "/sell/motor-cars",
    ]);
    for (const d of DEPARTMENTS) {
      expect(d.title.length).toBeGreaterThan(0);
      expect(d.bullets.length).toBeGreaterThan(0);
      expect(Boolean(d.categorySlug || d.contactType)).toBe(true);
    }
    for (const d of DEPARTMENTS.filter((x) => x.categorySlug)) {
      expect(d.departmentNoun, `${d.path} needs a noun for its evidence`).toBeTruthy();
    }
  });
});

const PLAIN: CoverTitleView = { look: "plain" };
const PHOTO: CoverTitleView = {
  look: "photo",
  src: "https://cdn.test/a.jpg",
  alt: "",
  credit: null,
};
const OBJECT: CoverTitleView = {
  look: "object",
  src: "https://cdn.test/b.jpg",
  alt: "",
  credit: { text: "Lot 7 · Vase · Sold for £900", href: "/lot/vase/l7" },
};

describe.each(DEPARTMENTS)("SellDepartmentView $path", (department) => {
  const props = department;
  const noun = department.departmentNoun ?? "works";
  const view = (over: Partial<Parameters<typeof SellDepartmentView>[0]> = {}) => (
    <SellDepartmentView {...props} departmentNoun={noun} evidence={null} cover={PLAIN} {...over} />
  );

  it("renders the shared selling template sections with the agreed defaults", () => {
    render(view());
    expect(screen.getByRole("heading", { level: 1, name: department.title })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "How it works" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What it costs" })).toBeTruthy();
    expect(screen.getByText(SELL_FEES_POINTS[0])).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Questions" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What to prepare" })).toBeTruthy();
    expect(screen.getByText(department.bullets[0] as string)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Our specialists" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Talk to a specialist" }).length).toBe(3);
    expect(screen.queryByText(/email me a link/i)).toBeNull();
    expect(screen.queryByText(/\d+(\.\d+)?\s?%/)).toBeNull();
  });

  it("has the trail inside the title, under Sell", () => {
    render(view());
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(trail).getByRole("link", { name: "Sell" }).getAttribute("href")).toBe("/sell");
    expect(screen.getByRole("heading", { level: 1 }).closest("header")).toContainElement(trail);
  });

  it("opens the form with the department chosen", () => {
    render(view());
    const sell = screen.getAllByRole("link", { name: /start a submission/i });
    expect(sell.length).toBeGreaterThan(0);
    if (department.categorySlug) {
      for (const link of sell) expect(link.getAttribute("href")).toContain(department.categorySlug);
    }
  });

  it("takes the look of its cover, and falls to the plain title without one", () => {
    const { container, rerender } = render(view({ cover: PHOTO }));
    expect(container.querySelector("header[data-variant='photo']")).not.toBeNull();
    rerender(view({ cover: OBJECT }));
    expect(container.querySelector("header[data-variant='object']")).not.toBeNull();
    expect(screen.getByRole("link", { name: /Lot 7/ }).getAttribute("href")).toBe("/lot/vase/l7");
    rerender(view({ cover: PLAIN }));
    expect(container.querySelector("header[data-variant='plain']")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: department.title })).toBeTruthy();
  });

  const withCategory = Boolean(department.categorySlug);

  it.runIf(withCategory)("says the next consignment deadline under the lead", () => {
    render(view({ evidence: evidence() }));
    expect(screen.getByText(`Consign ${noun} by 1 December for Winter Sale`)).toBeTruthy();
  });

  it.runIf(withCategory)("says no deadline when there is none", () => {
    render(view({ evidence: evidence({ deadline: null }) }));
    expect(screen.queryByText(/^Consign .* by /)).toBeNull();
  });

  it.runIf(withCategory)("shows one row of four sold works and what is on sale", () => {
    render(view({ evidence: evidence() }));
    expect(screen.getByRole("heading", { name: "Recently sold" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /All results/ })).toBeTruthy();
    expect(screen.getByText("Sold work 4")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "On sale now" })).toBeTruthy();
    expect(screen.getByText("On sale work one")).toBeTruthy();
  });

  it.runIf(withCategory)("hides the sold row below four works with a picture", () => {
    const three = evidence().sold.slice(0, 3);
    render(view({ evidence: evidence({ sold: three }) }));
    expect(screen.queryByRole("heading", { name: "Recently sold" })).toBeNull();
    expect(screen.getByRole("heading", { name: "On sale now" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "How it works" })).toBeTruthy();
  });

  it.runIf(withCategory)(
    "hides On sale now, with no empty message, when nothing is on sale",
    () => {
      render(view({ evidence: evidence({ onSale: [] }) }));
      expect(screen.getByRole("heading", { name: "Recently sold" })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "On sale now" })).toBeNull();
      expect(screen.queryByText(/nothing is on sale/i)).toBeNull();
    },
  );
});

describe("the selling template", () => {
  const ORDER = [
    "How it works",
    "WHAT",
    "What it costs",
    "Recently sold",
    "Our specialists",
    "Questions",
    "Ready to sell?",
  ];

  function order(what: string) {
    const names = screen.getAllByRole("heading").map((h) => h.textContent ?? "");
    return ORDER.map((n) => names.indexOf(n === "WHAT" ? what : n));
  }

  it("lists the sections in one order on the landing and on a department page", () => {
    const [, , prints] = DEPARTMENTS as [DepartmentProps, DepartmentProps, DepartmentProps];
    const first = render(<SellDepartmentView {...prints} evidence={evidence()} cover={PLAIN} />);
    const departmentOrder = order("What to prepare");
    first.unmount();
    render(
      <SellLandingView
        cover={PLAIN}
        tiles={sellDepartmentTiles({})}
        recentlySold={evidence().sold.map(({ lot }) => lot)}
        treatments={{} as never}
        faqItems={SELL_FAQ_ITEMS}
      />,
    );
    const landingOrder = order("What we sell");
    for (const o of [departmentOrder, landingOrder]) {
      expect(o.every((n) => n >= 0)).toBe(true);
      expect([...o].sort((a, b) => a - b)).toEqual(o);
    }
  });

  it("puts the closing action last and no heading after it", () => {
    render(
      <SellLandingView
        cover={PLAIN}
        tiles={[]}
        recentlySold={[]}
        treatments={{} as never}
        faqItems={SELL_FAQ_ITEMS}
      />,
    );
    const names = screen.getAllByRole("heading").map((h) => h.textContent);
    expect(names.at(-1)).toBe("Ready to sell?");
    expect(screen.queryByRole("heading", { name: "Recently sold" })).toBeNull();
  });
});
