import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  ACCOUNT_BODY_PADDING_Y,
  ACCOUNT_FAMILY_BAR,
  ACCOUNT_HEADER_HEIGHT,
  ACCOUNT_MENU_WIDTH,
  PAGE_WIDTH,
} from "@/components/shell/page-layout";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountPageLoading, SectionLoading } from "./account-loading";
import { MoneyLoading, PortfolioBodyLoading, WorkLoading } from "./portfolio-loadings";
import {
  ApplicationSectionLoading,
  ArtistSectionsLoading,
  PayoutsLoading,
  SellingApplicationLoading,
  SellingArtworksLoading,
  SellingListLoading,
  SellingSalesLoading,
  SellingStatsListLoading,
} from "./selling-loadings";
import { HelpLoading, PrivacyLoading } from "./settings-loadings";
import {
  HeaderSkeleton,
  ListCardSkeleton,
  RecordCardSkeleton,
  StagesCardSkeleton,
  StatsSkeleton,
} from "./skeleton-parts";

const SCREENS: Array<[string, () => React.ReactElement]> = [
  ["help", HelpLoading],
  ["privacy", PrivacyLoading],
  ["money", MoneyLoading],
  ["work", WorkLoading],
  ["application", SellingApplicationLoading],
  ["artworks", SellingArtworksLoading],
  ["sales", SellingSalesLoading],
];

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("loading screens", () => {
  it.each(SCREENS)("%s is one busy status with the bars hidden", (_name, Screen) => {
    const html = renderToStaticMarkup(<Screen />);
    expect(count(html, 'role="status"')).toBe(1);
    expect(count(html, 'aria-busy="true"')).toBe(1);
    expect(count(html, 'class="sr-only"')).toBe(1);
    // every bar sits inside the hidden layer, none announces itself
    expect(count(html, 'aria-hidden="true"')).toBeGreaterThanOrEqual(count(html, "lax-skeleton"));
    expect(count(html, "lax-skeleton")).toBeGreaterThan(3);
  });

  it.each([
    ["part", () => <SellingListLoading label="Loading your payouts" />],
    ["part with figures", () => <SellingStatsListLoading label="Loading your sales" />],
    ["payouts page", () => <PayoutsLoading />],
    ["application part", () => <ApplicationSectionLoading />],
    ["portfolio body", () => <PortfolioBodyLoading />],
    ["artist lists", () => <ArtistSectionsLoading />],
  ])("a %s inside a page is one status too", (_name, Part) => {
    const html = renderToStaticMarkup(<Part />);
    expect(count(html, 'role="status"')).toBe(1);
    expect(count(html, 'class="sr-only"')).toBe(1);
  });

  it("says what is loading, in plain words, once", () => {
    const html = renderToStaticMarkup(<HelpLoading />);
    expect(html).toContain('<span class="sr-only">Loading help</span>');
  });

  it("uses the kit's tokens: no raw colours, no off-scale type", () => {
    for (const [, Screen] of SCREENS) {
      const html = renderToStaticMarkup(<Screen />);
      expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|text-\[/i);
    }
  });
});

describe("AccountPageLoading", () => {
  const render = (width: "narrow" | "wide" = "narrow") =>
    renderToStaticMarkup(
      <AccountPageLoading label="Loading" width={width}>
        x
      </AccountPageLoading>,
    );

  it("keeps the page column: the gutters, the menu's space and the width", () => {
    expect(render()).toContain(PAGE_WIDTH.narrow);
    expect(render()).toContain("px-4");
    expect(render()).toContain(ACCOUNT_MENU_WIDTH);
    expect(render("wide")).toContain(PAGE_WIDTH.wide);
  });

  it("draws the frame as AccountFrame lays it out, so nothing moves when the page arrives", () => {
    const html = render();
    expect(html).toContain(ACCOUNT_HEADER_HEIGHT);
    expect(html).toContain(ACCOUNT_FAMILY_BAR);
    expect(html).toContain(ACCOUNT_BODY_PADDING_Y);
    expect(html).toContain("bg-lax-footer-bg");
    expect(html).toContain("lg:hidden"); // the tab bar and its space, on a phone only
  });

  it("has the skip link's target, and one busy status inside it", () => {
    const html = render();
    expect(count(html, '<main id="main-content"')).toBe(1);
    expect(count(html, 'role="status"')).toBe(1);
    expect(html.indexOf('<main id="main-content"')).toBeLessThan(html.indexOf('role="status"'));
  });

  it("hides the chrome from assistive technology and adds no landmark", () => {
    const html = render();
    expect(html).not.toContain("<header");
    expect(html).not.toContain("<footer");
    expect(html).not.toContain("<nav");
  });
});

describe("SectionLoading", () => {
  it("keeps the page's 32px gap between its parts", () => {
    expect(renderToStaticMarkup(<SectionLoading label="Loading">x</SectionLoading>)).toContain(
      "gap-8",
    );
  });
});

describe("parts", () => {
  it("draws no more rows than there are keys, and none when asked for none", () => {
    expect(count(renderToStaticMarkup(<ListCardSkeleton rows={2} />), "flex-col gap-2")).toBe(2);
    expect(count(renderToStaticMarkup(<ListCardSkeleton rows={99} />), "flex-col gap-2")).toBe(6);
    expect(count(renderToStaticMarkup(<ListCardSkeleton rows={0} />), "flex-col gap-2")).toBe(0);
  });

  it("puts a 44px control on each row only when the rows are acted on", () => {
    expect(renderToStaticMarkup(<ListCardSkeleton rows={1} />)).not.toContain("h-11");
    expect(renderToStaticMarkup(<ListCardSkeleton rows={1} control />)).toContain("h-11");
  });

  it("draws the header as the title and the line under it", () => {
    expect(count(renderToStaticMarkup(<HeaderSkeleton />), "lax-skeleton")).toBe(2);
  });

  it("draws two lists, each under its own title, for the artworks and their sales", () => {
    const html = renderToStaticMarkup(<ArtistSectionsLoading />);
    expect(count(html, "divide-y")).toBe(2);
    expect(html).not.toContain("h-11");
  });

  it("leaves the control off a list's rows when the real rows have none", () => {
    expect(
      renderToStaticMarkup(<SellingListLoading label="Loading" control={false} />),
    ).not.toContain("h-11");
    expect(renderToStaticMarkup(<SellingListLoading label="Loading" />)).toContain("h-11");
  });

  it("draws the application as one padded card with three stages and no list control", () => {
    const route = renderToStaticMarkup(<SellingApplicationLoading />);
    const part = renderToStaticMarkup(<ApplicationSectionLoading />);
    expect(count(route, "divide-y")).toBe(0);
    expect(count(part, "grid-cols-3")).toBe(1);
    expect(route).toContain("grid-cols-3");
    expect(renderToStaticMarkup(<StagesCardSkeleton />)).toContain("p-4 sm:p-6");
  });

  it("draws a record card of the work without a button", () => {
    const html = renderToStaticMarkup(<RecordCardSkeleton lines={2} />);
    expect(html).not.toContain("h-11");
    // inside the page (the frame has 44px bars of its own), only the way back is 44px
    const main = renderToStaticMarkup(<WorkLoading />).split('<main id="main-content"')[1] ?? "";
    expect(count(main, "h-11")).toBe(1);
  });

  it("leaves the control off the sales rows, which are only read", () => {
    const main =
      renderToStaticMarkup(<SellingSalesLoading />).split('<main id="main-content"')[1] ?? "";
    expect(main).not.toContain("h-11");
    expect(
      renderToStaticMarkup(<SellingStatsListLoading label="Loading" control={false} />),
    ).not.toContain("h-11");
  });

  it("draws four figures, two across on a phone", () => {
    const html = renderToStaticMarkup(<StatsSkeleton />);
    expect(html).toContain("grid-cols-2");
    expect(count(html, "h-7")).toBe(4);
  });
});

/** The routes under /account, found on disk: each must show something while it loads. */
function pageDirs(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (!statSync(full).isDirectory()) continue;
    pageDirs(full, found);
  }
  if (readdirSync(dir).includes("page.tsx")) found.push(dir);
  return found;
}

describe("account routes", () => {
  const root = path.resolve(__dirname, "../../app/account");
  const routes = pageDirs(root);

  it("finds the routes", () => {
    expect(routes.length).toBeGreaterThanOrEqual(19);
  });

  // The Selling entry only redirects, so it needs no screen of its own.
  const redirectOnly = new Set([path.join(root, "selling")]);

  // These routes change themselves after a server action (delete, devices, email, name, phone,
  // addresses, edition requests, payout account, data export) with `router.refresh()`, or after a
  // new search (portfolio). On a production build a `loading.tsx` on them, or on /account itself,
  // leaves the boundary suspended on a page reached by a full load and the new screen never
  // shows, so they render without one.
  const noBoundary = new Set(
    [
      // Home: a boundary on /account itself is inherited by every page below it.
      "",
      // Refreshes after an email change is confirmed.
      "email-change",
      // Re-renders on every new search; streams its own body behind `Suspense` instead.
      "portfolio",
      // Revalidated after an alert preference is saved, so a boundary would flash on every save.
      "alerts",
      // Refreshes after a name, phone or address is saved.
      "profile",
      // Refreshes after a signed-in device is removed or a sign-in method changes.
      "security",
      // Refreshes after the deletion is requested or cancelled.
      path.join("security", "delete"),
      // Refreshes after an edition request; streams its own parts behind `Suspense`.
      path.join("selling", "editions"),
      // Refreshes after the payout account changes; streams its own parts behind `Suspense`.
      path.join("selling", "payouts"),
      // Refreshes after a data export is requested.
      path.join("privacy", "download"),
      // A static failure page: a skeleton would flash before a page that is already known.
      path.join("selling", "sales", "statement-unavailable"),
    ].map((r) => path.join(root, r)),
  );

  it.each(routes.map((dir) => [path.relative(root, dir) || "(home)", dir] as const))(
    "%s has a loading screen, unless it refreshes itself",
    (_name, dir) => {
      if (redirectOnly.has(dir)) return;
      const files = readdirSync(dir);
      if (noBoundary.has(dir)) expect(files).not.toContain("loading.tsx");
      else expect(files).toContain("loading.tsx");
    },
  );
});
