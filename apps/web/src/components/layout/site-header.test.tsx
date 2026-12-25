import { BidHeroSignal } from "@/components/layout/bid-hero-signal";
import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { SiteHeader } from "@/components/layout/site-header";
import type { BidAttention } from "@/hooks/use-bid-attention";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import { BID_MARK } from "@auction/branding/bid-mark";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let attention: BidAttention;
let pathname = "/";

vi.mock("@/lib/auth/use-app-session", () => ({
  useAppSession: () => ({ user: null, pending: false }),
}));
// The prompt and the phone account button load for a signed-in visitor only; the session is
// not what these tests are about, so the gate lets them through.
vi.mock("@/components/layout/signed-in-only", () => ({ whenSignedIn: (part: unknown) => part }));

vi.mock("@/hooks/use-bid-attention", () => ({ useBidAttention: () => attention }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/layout/header-mega-nav", () => ({
  HeaderMegaNav: ({
    logo,
    trailing,
  }: {
    logo: React.ReactNode;
    trailing: React.ReactNode;
  }) => (
    <nav aria-label="Primary">
      {logo}
      {trailing}
    </nav>
  ),
}));

vi.mock("@/components/layout/header-search", () => ({
  HeaderSearchTrigger: ({ layout }: { layout: string }) => (
    <button type="button" data-testid={`search-${layout}`}>
      Search
    </button>
  ),
}));

vi.mock("@/components/layout/bid-header-account", () => ({
  BidHeaderAccount: () => (
    <button type="button" data-testid="account-entry">
      Account
    </button>
  ),
}));

vi.mock("@/components/layout/theme-toggle", () => ({
  ThemeToggle: () => <button type="button">Switch to dark theme</button>,
}));

vi.mock("@/components/layout/bid-phone-menu-mount", () => ({
  BidPhoneMenuMount: ({ open }: { open: boolean }) => (open ? <dialog open>Menu</dialog> : null),
}));

vi.mock("@/components/marketing/chrome-icon-button", async () => {
  const { forwardRef } = await import("react");
  return {
    ChromeIconButton: forwardRef<
      HTMLButtonElement,
      { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>
    >(function ChromeIconButton({ label, children, ...rest }, ref) {
      return (
        <button type="button" ref={ref} aria-label={label} {...rest}>
          {children}
        </button>
      );
    }),
  };
});

const FAMILY: LaxFamilyLinkVm[] = [
  { id: "art", label: "lax.art", href: "https://lax.art", current: false },
  { id: "bid", label: "lax.bid", href: "/", current: true },
  { id: "account", label: "lax account", href: "https://account.lax.art", current: false },
];

const GUEST: BidAttention = {
  signedIn: false,
  viewer: null,
  pending: false,
  attention: null,
  chip: null,
};
const OUTBID: BidAttention = {
  signedIn: true,
  viewer: { displayName: "Jordan Hale", email: "jordan@example.com" },
  pending: false,
  attention: null,
  chip: {
    kind: "payment-due",
    label: "Payment due",
    href: "/purchases",
    accessibleName: "Payment due. Go to Purchases",
  },
};

beforeEach(() => {
  attention = GUEST;
  pathname = "/";
});

describe("SiteHeader", () => {
  it("uses the Bid lockup: Bid's bare mark below 400px, mark and .BID tag from 400px (28px), the full lockup from 1024px (40px)", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const lockups = screen.getAllByRole("img", { hidden: true, name: "lax bid" });
    expect(lockups).toHaveLength(3);
    const [mark, phone, desktop] = lockups;
    expect(mark?.getAttribute("class")).toContain("h-7");
    expect(mark?.getAttribute("class")).toContain("min-[400px]:hidden");
    // Bid's own mark (the A holds the gavel), not the plain LAX mark.
    expect(mark?.getAttribute("viewBox")).toBe(BID_MARK.viewBox);
    expect(phone?.getAttribute("class")).toContain("h-7");
    expect(phone?.getAttribute("class")).toContain("hidden");
    expect(phone?.getAttribute("class")).toContain("min-[400px]:block");
    expect(phone?.getAttribute("class")).toContain("lg:hidden");
    expect(desktop?.getAttribute("class")).toContain("h-10");
    expect(desktop?.getAttribute("class")).toContain("lg:block");
    // Not the gavel-only short mark image.
    expect(document.querySelector('img[src*="logo-short"]')).toBeNull();
    expect(screen.getByRole("link", { name: "lax bid home" })).toHaveAttribute("href", "/");
  });

  it("makes the main row the slim 56px bar up to a tablet and 72px on a desktop", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const row = screen.getByRole("navigation", { name: "Primary" }).parentElement;
    expect(row?.className).toContain("h-14");
    expect(row?.className).not.toContain("md:h-16");
    expect(row?.className).toContain("lg:h-[72px]");
  });

  it("shows About us, Contact us and FAQ as the top bar's help links", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const help = within(screen.getByRole("navigation", { name: "Help" }));
    expect(help.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "About us",
      "Contact us",
      "FAQ",
    ]);
  });

  it("lets the 36px top bar scroll away while the main row stays", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const header = screen.getByRole("banner");
    expect(header.className).toContain("lg:translate-y-[calc(var(--lax-top-bar-shift,0px)*-1)]");
    expect(screen.getByTestId("lax-family-bar").className).toContain("min-h-9");
  });

  it("puts search, theme, account and the menu in the row, in that order", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const slots = screen.getByTestId("top-bar-slots");
    expect(Array.from(slots.children).map((slot) => slot.getAttribute("data-slot"))).toEqual([
      "search-field",
      "search-icon",
      "product-action",
      "account",
      "menu",
    ]);
    const theme = screen.getByRole("button", { name: /switch to dark theme/i });
    expect(theme.closest("[data-slot]")?.getAttribute("data-slot")).toBe("product-action");
    expect(screen.getByTestId("search-pill").closest("[data-slot]")).toHaveAttribute(
      "data-slot",
      "search-field",
    );
    expect(screen.getByTestId("search-icon").closest("[data-slot]")).toHaveAttribute(
      "data-slot",
      "search-icon",
    );
  });

  it("keeps the theme control out of the row below 1024px (the menu holds it)", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const theme = screen.getByRole("button", { name: /switch to dark theme/i });
    expect(theme.parentElement?.className).toContain("hidden");
    expect(theme.parentElement?.className).toContain("lg:flex");
  });

  it("shows only the menu button and the lockup on a phone: the account entry is hidden below 768px", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    expect(screen.getByTestId("account-entry").closest("[data-slot]")?.className).toContain(
      "hidden md:block",
    );
    const menu = screen.getByRole("button", { name: "Open menu" });
    expect(menu.closest("[data-slot]")).toHaveAttribute("data-slot", "menu");
    expect(menu.className).toContain("lg:hidden");
  });

  it("opens the phone menu from the menu button", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("keeps the transparent header over a hero: white text and a white lockup, phones too", () => {
    render(<SiteHeader chromeVariant="transparentUntilScroll" familyLinks={FAMILY} />);
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-header-tone", "on-dark");
    expect(header.className).toContain("bg-transparent");
    // The lockup and the top bar are drawn on the server and take the tone from the header.
    expect(header.className).toContain("group/header");
    expect(screen.getByTestId("bid-header-lockup").className).toContain(
      "group-data-[header-tone=on-dark]/header:text-hero-foreground",
    );
  });

  it("uses the logo ink for the lockup on a solid header", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    expect(screen.getByRole("banner")).toHaveAttribute("data-header-tone", "on-light");
    // The page's text in light; the brand's light cream in dark (globals.css, tokens-dark.css).
    expect(screen.getByTestId("bid-header-lockup").className).toContain("text-logo-ink");
  });
});

describe("SiteHeader attention prompt", () => {
  it("shows nothing when nothing is pressing", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    expect(screen.queryByTestId("attention-strip")).toBeNull();
    expect(screen.queryByTestId("attention-chip")).toBeNull();
  });

  it("is a strip under the bar below 640px and a chip in the row from 640px, one link each", async () => {
    attention = OUTBID;
    render(<SiteHeader familyLinks={FAMILY} />);
    const strips = await screen.findAllByTestId("attention-strip", {}, { timeout: 15_000 });
    const row = screen.getByRole("navigation", { name: "Primary" }).parentElement;
    // The visible strip is the one under the row: it follows the row in the document.
    const underBar = strips.find((strip) => strip.closest('[data-placement="strip"]'));
    expect(underBar).toBeTruthy();
    expect(underBar?.closest('[data-placement="strip"]')?.className).toContain("sm:hidden");
    expect(
      (row as Node).compareDocumentPosition(underBar as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(underBar).toHaveTextContent("Payment due");
    expect(underBar).toHaveTextContent("Pay now");
    expect(underBar).toHaveAttribute("href", "/purchases");
    const inRow = screen
      .getAllByTestId("attention-chip")
      .find((chip) => chip.closest('[data-placement="bar"]'));
    expect(inRow?.closest('[data-placement="bar"]')?.className).toContain("max-sm:hidden");
    expect(row?.contains(inRow as Node)).toBe(true);
  });
});

describe("SiteHeader over the cover photograph", () => {
  const scrollTo = (y: number) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
  };

  beforeEach(() => scrollTo(0));

  // The surface is timed by `.marketing-header-surface` (packages/marketing-ui, marketing-header.css),
  // which fades only the background and border on the motion tokens and drops the transition under
  // reduced motion. The class string carries no transition utility and no backdrop-filter (the blur
  // switches at once; docs/design/motion.md, MO15). `supports-[backdrop-filter]:` is a feature query
  // on the solid background, not a filter, so it is set aside before the check.
  const expectStylesheetTimedSurface = (className: string) => {
    expect(className.split(/\s+/)).toContain("marketing-header-surface");
    expect(className).not.toContain("transition");
    expect(className.replaceAll("supports-[backdrop-filter]:", "")).not.toContain(
      "backdrop-filter",
    );
  };

  it("is solid until a cover photograph is on the page", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-chrome-variant", "solid");
    expect(header).toHaveAttribute("data-header-tone", "on-light");
    expect(header.className).not.toContain("bg-transparent");
  });

  it("goes transparent with light type over the photograph, and solid once the page scrolls", () => {
    render(
      <>
        <SiteHeader familyLinks={FAMILY} />
        <BidHeroSignal />
      </>,
    );
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-chrome-variant", "transparentUntilScroll");
    expect(header).toHaveAttribute("data-header-tone", "on-dark");
    expect(header.className).toContain("bg-transparent");
    expectStylesheetTimedSurface(header.className);

    scrollTo(200);
    expect(header).toHaveAttribute("data-header-tone", "on-light");
    expect(header.className).not.toContain("bg-transparent");
    expectStylesheetTimedSurface(header.className);
    expect(header).toHaveAttribute("data-at-top", "false");

    scrollTo(0);
    expect(header).toHaveAttribute("data-header-tone", "on-dark");
  });

  it("is solid while the phone menu is open, and again when the photograph goes", () => {
    const view = render(
      <>
        <SiteHeader familyLinks={FAMILY} />
        <BidHeroSignal />
      </>,
    );
    const header = screen.getByRole("banner");
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(header.className).not.toContain("bg-transparent");
    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    expect(header.className).toContain("bg-transparent");

    view.rerender(<SiteHeader familyLinks={FAMILY} />);
    expect(header).toHaveAttribute("data-chrome-variant", "solid");
  });

  it("stays solid on a page that cannot have a cover, even if one is registered", () => {
    pathname = "/purchases";
    render(
      <>
        <SiteHeader familyLinks={FAMILY} />
        <BidHeroSignal />
      </>,
    );
    expect(screen.getByRole("banner")).toHaveAttribute("data-chrome-variant", "solid");
  });
});

describe("SiteHeader first paint", () => {
  it("marks a header on the home route as waiting for the cover, in the server's HTML", () => {
    // The stylesheet draws it transparent when the cover's own marker is in the same HTML.
    const html = renderToString(<SiteHeader familyLinks={FAMILY} />);
    expect(html).toContain("data-hero-pending");
    expect(html).toContain('data-chrome-variant="solid"');
  });

  it("does not mark a header on a page that cannot have a cover", () => {
    pathname = "/purchases";
    expect(renderToString(<SiteHeader familyLinks={FAMILY} />)).not.toContain("data-hero-pending");
  });

  it("does not mark a header whose variant was chosen by the page", () => {
    expect(
      renderToString(<SiteHeader chromeVariant="transparentUntilScroll" familyLinks={FAMILY} />),
    ).not.toContain("data-hero-pending");
  });

  it("lets go of the mark once the page's scripts have run, so the header's own state governs", () => {
    render(<SiteHeader familyLinks={FAMILY} />);
    expect(screen.getByRole("banner")).not.toHaveAttribute("data-hero-pending");
  });

  it("hands the featured artists to the Artists section as its aside, and leaves the others plain", () => {
    const tiles = [
      {
        id: "a1",
        name: "Ines Calder",
        href: "/artists/ines-calder",
        picture: { source: "none" as const, url: null },
        subline: "British · b. 1971",
      },
    ];
    const element = SiteHeader({ nav: getMarketingMegaMenuSections(), menuArtists: tiles });
    const nav = (element.props as { nav: MegaMenuSection[] }).nav;
    for (const section of nav) {
      if (section.id === "artists") expect(section.aside).toBeDefined();
      else expect(section.aside).toBeUndefined();
    }
  });

  it("leaves the Artists section as the plain list when there are no featured artists", () => {
    const element = SiteHeader({ nav: getMarketingMegaMenuSections() });
    const nav = (element.props as { nav: MegaMenuSection[] }).nav;
    expect(nav.find((section) => section.id === "artists")?.aside).toBeUndefined();
  });

  it("hands the sales to the Auctions section as its aside, and leaves it plain with none", () => {
    const auctions = {
      kind: "coming-up" as const,
      tiles: [
        {
          id: "s1",
          href: "/sales/a/s1",
          title: "Sale",
          picture: { kind: "none" as const, src: null },
          isLive: false,
          line1: "Sat 19 Dec, 11:00 GMT",
          line2: null,
        },
      ],
    };
    const withTiles = SiteHeader({ nav: getMarketingMegaMenuSections(), menuAuctions: auctions });
    for (const section of (withTiles.props as { nav: MegaMenuSection[] }).nav) {
      if (section.id === "auctions") expect(section.aside).toBeDefined();
      else expect(section.aside).toBeUndefined();
    }
    const plain = SiteHeader({ nav: getMarketingMegaMenuSections() });
    const nav = (plain.props as { nav: MegaMenuSection[] }).nav;
    expect(nav.find((section) => section.id === "auctions")?.aside).toBeUndefined();
  });

  it("hands the results to the Results section as its aside, dropping its plain link, and leaves it a link with none", () => {
    const results = {
      tiles: [
        {
          id: "r1",
          href: "/sales/a/r1",
          title: "Sale",
          picture: { kind: "none" as const, src: null },
          line1: "Ended Thu 10 Dec",
          line2: null,
        },
      ],
    };
    const withTiles = SiteHeader({ nav: getMarketingMegaMenuSections(), menuResults: results });
    for (const section of (withTiles.props as { nav: MegaMenuSection[] }).nav) {
      if (section.id === "results") {
        expect(section.aside).toBeDefined();
        expect(section.linkHref).toBeUndefined();
      } else expect(section.aside).toBeUndefined();
    }
    const plain = SiteHeader({ nav: getMarketingMegaMenuSections() });
    const results2 = (plain.props as { nav: MegaMenuSection[] }).nav.find(
      (s) => s.id === "results",
    );
    expect(results2?.aside).toBeUndefined();
    expect(results2?.linkHref).toBe("/results");
  });

  it("hands the Sell promo to the Sell section as its aside, and leaves it a plain list with none", () => {
    const promo = {
      href: "/selling/new",
      title: "Start a submission",
      line: "Free valuation from our specialists",
      picture: { kind: "cover" as const, src: "covers/sell.jpg", focal: { x: 0.5, y: 0.5 } },
    };
    const withPromo = SiteHeader({ nav: getMarketingMegaMenuSections(), menuSellPromo: promo });
    for (const section of (withPromo.props as { nav: MegaMenuSection[] }).nav) {
      if (section.id === "sell") expect(section.aside).toBeDefined();
      else expect(section.aside).toBeUndefined();
    }
    const plain = SiteHeader({ nav: getMarketingMegaMenuSections() });
    const sell = (plain.props as { nav: MegaMenuSection[] }).nav.find((s) => s.id === "sell");
    expect(sell?.aside).toBeUndefined();
    expect(sell?.items.length).toBeGreaterThan(0);
  });
});
