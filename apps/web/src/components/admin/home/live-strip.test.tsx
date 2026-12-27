import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeLiveStripData } from "@/lib/admin/home/home-sales-data";
import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { PlainLink } from "@auction/ui/lax/link";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOME_FIXTURE_NOW } from "./home-metrics-fixtures";
import { homeSalesFixture } from "./home-summary-fixtures";
import { LiveStrip, LiveStripSkeleton, toLiveSale } from "./live-strip";

// The strip counts from the shared clock, so the tests hold it at the fixture's time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(HOME_FIXTURE_NOW);
  replaceDefaultClockStore(
    createClockStore({
      source: createClockSource({ wallNow: () => Date.now(), monotonicNow: () => Date.now() }),
    }),
  );
});
afterEach(() => {
  replaceDefaultClockStore(null);
  vi.useRealTimers();
});

const operator = homeSalesFixture({ live: "both", operator: true });
const finance = homeSalesFixture({ live: "both", money: true, operator: true });
const live = (rows: typeof operator, liveSales = 0): HomeLiveStripData => ({
  rows: rows.filter((row) => row.live),
  liveSales,
});

const strip = (props: Partial<React.ComponentProps<typeof LiveStrip>> = {}) =>
  render(
    <LiveStrip
      load={homeReady(live(operator))}
      variant="full"
      showHammer={false}
      now={HOME_FIXTURE_NOW}
      Link={PlainLink}
      {...props}
    />,
  );

describe("Live now strip", () => {
  it("is drawn only while a sale is live", () => {
    const { container } = strip({ load: homeReady({ rows: [], liveSales: 0 }) });
    expect(container).toBeEmptyDOMElement();
  });

  it("gives people with saleroom access Open console and View sale, busiest first", () => {
    strip();
    const region = screen.getByRole("region", { name: "Live now" });
    const titles = within(region)
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titles).toEqual(["Coins, Medals and Banknotes", "Watches and Fine Jewellery"]);
    expect(within(region).getAllByRole("link", { name: /Open console/ })).toHaveLength(2);
    expect(within(region).getAllByRole("link", { name: /View sale/ })).toHaveLength(2);
    expect(region).toHaveTextContent("Lot 17 of 180 · closing now");
    expect(region).toHaveTextContent("First lot closes in 3h 28m · 18:00 GMT");
    expect(region).toHaveTextContent("1,412 bids · 324 bidders");
  });

  it("hands every live row to the banner, so the busiest three are chosen from all of them", () => {
    const many = homeSalesFixture({ live: "many", operator: true });
    strip({ load: homeReady(live(many, 7)) });
    const region = screen.getByRole("region", { name: "Live now" });
    const titles = within(region)
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    // Busiest first: the sale with the most bids leads, and the quietest two are cut.
    expect(titles).toEqual([
      "Coins, Medals and Banknotes",
      "Watches and Fine Jewellery",
      "Modern and Contemporary Art",
    ]);
    // "N more" counts every live sale the summary knows of, not only the rows it was given.
    expect(within(region).getByRole("link", { name: /4 more live sales/ })).toHaveAttribute(
      "href",
      "/admin/saleroom",
    );
  });

  it("counts 'N more' from the sales read's count of live sales", () => {
    const many = homeSalesFixture({ live: "many", operator: true });
    strip({ load: homeReady(live(many, many.filter((row) => row.live).length)) });
    expect(screen.getByRole("link", { name: /2 more live sales/ })).toBeInTheDocument();
  });

  it("gives everyone else one quiet line with View sale only", () => {
    strip({ variant: "quiet" });
    const region = screen.getByRole("region", { name: "Live now" });
    expect(region).toHaveTextContent(
      "LiveCoins, Medals and Banknotes is live and 1 more · View sale",
    );
    expect(within(region).queryByRole("link", { name: /Open console/ })).toBeNull();
    expect(within(region).getAllByRole("link")).toHaveLength(1);
  });

  it("shows the hammer only with finance access and only once lots have sold", () => {
    const wine = finance[0];
    const watches = finance[1];
    if (!wine || !watches) throw new Error("fixture");
    expect(toLiveSale(wine, true, HOME_FIXTURE_NOW)?.hammer).toBe("£213k");
    expect(toLiveSale(wine, false, HOME_FIXTURE_NOW)?.hammer).toBeUndefined();
    // Before any lot has closed there is no hammer to show, even with finance access.
    expect(toLiveSale(watches, true, HOME_FIXTURE_NOW)?.hammer).toBeUndefined();
    // A live sale with nothing sold yet has no hammer, never £0.
    const unsold = { ...wine, live: { ...(wine.live as NonNullable<typeof wine.live>), sold: 0 } };
    expect(toLiveSale(unsold, true, HOME_FIXTURE_NOW)?.hammer).toBeUndefined();
    strip({ load: homeReady(live(finance)), showHammer: true });
    expect(screen.getByRole("region", { name: "Live now" })).toHaveTextContent(
      "Hammer so far £213k",
    );
  });

  it("never shows money to a viewer whose rows carry none", () => {
    strip({ showHammer: true });
    expect(screen.getByRole("region", { name: "Live now" })).not.toHaveTextContent("Hammer");
  });

  describe("closing-from date", () => {
    const base = operator.find((row) => row.live);
    const baseLive = base?.live;
    if (!base || !baseLive) throw new Error("fixture");
    const closingAt = (iso: string): typeof base => ({
      ...base,
      live: { ...baseLive, firstLotClosesAt: iso },
    });

    it("shows the time alone when the close is today in London", () => {
      expect(
        toLiveSale(closingAt("2026-12-21T18:00:00Z"), false, HOME_FIXTURE_NOW)?.closesFrom,
      ).toBe("18:00 GMT");
    });

    it("adds the weekday and date when the close is on another day", () => {
      expect(
        toLiveSale(closingAt("2026-12-22T13:00:00Z"), false, HOME_FIXTURE_NOW)?.closesFrom,
      ).toBe("Tue 22 Dec, 13:00 GMT");
    });

    it("names BST in summer and GMT in winter", () => {
      const summer = new Date("2026-09-07T09:00:00Z");
      expect(toLiveSale(closingAt("2026-09-08T12:00:00Z"), false, summer)?.closesFrom).toBe(
        "Tue 8 Sep, 13:00 BST",
      );
      expect(toLiveSale(closingAt("2026-09-07T12:00:00Z"), false, summer)?.closesFrom).toBe(
        "13:00 BST",
      );
    });

    it("reads the day in London: 23:30 UTC in summer is already tomorrow", () => {
      const summer = new Date("2026-07-14T12:00:00Z");
      expect(toLiveSale(closingAt("2026-07-14T23:30:00Z"), false, summer)?.closesFrom).toBe(
        "Wed 15 Jul, 00:30 BST",
      );
    });
  });

  it("skips a sale that is not live", () => {
    const upcoming = operator.find((row) => !row.live);
    if (!upcoming) throw new Error("fixture");
    expect(toLiveSale(upcoming, true, HOME_FIXTURE_NOW)).toBeNull();
  });

  it("fails on its own, keeping the strip's height, with Try again and the saleroom for those who have it", () => {
    strip({ load: HOME_UNAVAILABLE, retry: <button type="button">Try again</button> });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Live now could not load");
    expect(alert).toHaveTextContent("The rest of Home is up to date.");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "saleroom" })).toHaveAttribute(
      "href",
      "/admin/saleroom",
    );
  });

  it("never sends a viewer without saleroom access to the saleroom when it fails", () => {
    strip({
      variant: "quiet",
      load: HOME_UNAVAILABLE,
      retry: <button type="button">Try again</button>,
    });
    const alert = screen.getByRole("alert");
    expect(within(alert).queryByRole("link", { name: "saleroom" })).toBeNull();
    expect(within(alert).getByRole("link", { name: "sales list" })).toHaveAttribute(
      "href",
      "/admin/sales",
    );
    for (const link of within(alert).queryAllByRole("link")) {
      expect(link.getAttribute("href")).not.toBe("/admin/saleroom");
    }
  });

  it("is left out when the viewer is refused", () => {
    const { container } = strip({ load: HOME_FORBIDDEN });
    expect(container).toBeEmptyDOMElement();
  });

  it("has a skeleton in both variants", () => {
    const { rerender } = strip({ load: "loading" });
    expect(screen.getByRole("region", { name: "Live now" })).toHaveAttribute("aria-busy", "true");
    rerender(
      <LiveStrip
        load="loading"
        variant="quiet"
        showHammer={false}
        now={HOME_FIXTURE_NOW}
        Link={PlainLink}
      />,
    );
    expect(screen.getByRole("region", { name: "Live now" })).toHaveAttribute("aria-busy", "true");
  });

  it("draws its skeleton only when the sales read counts a live sale, so nothing flashes", () => {
    expect(
      render(<LiveStripSkeleton variant="full" liveSales={0} />).container,
    ).toBeEmptyDOMElement();
    expect(
      render(<LiveStripSkeleton variant="full" liveSales={null} />).container,
    ).toBeEmptyDOMElement();
    expect(
      render(<LiveStripSkeleton variant="full" liveSales={undefined} />).container,
    ).toBeEmptyDOMElement();
    render(<LiveStripSkeleton variant="full" liveSales={2} />);
    expect(screen.getByRole("region", { name: "Live now" })).toHaveAttribute("aria-busy", "true");
  });
});
