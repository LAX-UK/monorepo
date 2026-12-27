import { buildAccountNav, buildProductBar } from "@/server/domain/account-nav.vm";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AccountFrame } from "./account-frame";
import { PAGE_WIDTH } from "./page-layout";

vi.mock("next/navigation", () => ({ usePathname: () => "/account/portfolio/money" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const config = {
  bidPublicUrl: "https://lax.bid",
  laxArtPublicUrl: "https://lax.art",
  shopPublicUrl: "https://shop.lax.bid",
};
const support = {
  helpCentre: "https://lax.bid/faq",
  contact: "https://lax.bid/contact",
  terms: "https://lax.bid/terms",
  privacyPolicy: "https://lax.bid/privacy",
  legalIndex: "https://lax.bid/legal",
  cookies: "https://lax.bid/cookies",
};
const viewer = {
  displayName: "Ada Lovelace",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

function render(signedIn: boolean) {
  return renderToStaticMarkup(
    <AccountFrame
      viewer={signedIn ? viewer : null}
      nav={signedIn ? buildAccountNav({ support }) : []}
      products={buildProductBar(config)}
      support={support}
    >
      <p>Page body</p>
    </AccountFrame>,
  );
}

describe("AccountFrame signed in", () => {
  const html = render(true);

  it("shows the product bar with Account as the current product", () => {
    expect(html).toContain('aria-label="lax family"');
    for (const label of ["lax art", "lax shop", "lax bid", "lax account"]) {
      expect(html).toContain(label);
    }
    expect(html).toMatch(/aria-current="true"[^>]*>lax account</);
  });

  it("wears the lockup as a named, focusable link, a theme toggle and the account menu", () => {
    const home = html.match(/<a[^>]*aria-label="lax account home"[^>]*>/)?.[0] ?? "";
    expect(home).toContain('href="/"');
    expect(home).toContain("focus-visible:");
    expect(html).toContain("Switch to dark theme");
    expect(html).toContain('aria-label="Account menu, Ada Lovelace"');
    expect(html).not.toContain("Account menu for");
  });

  it("draws the compact lockup below lg and the full one from lg", () => {
    const header = html.slice(0, html.indexOf("<main"));
    expect(header).toMatch(/class="[^"]*lg:hidden[^"]*"/);
    expect(header.match(/<svg/g)?.length).toBeGreaterThanOrEqual(2);
    expect(header).toContain("h-8 w-auto text-logo-ink lg:hidden");
    expect(header).toContain("hidden h-10 w-auto text-logo-ink lg:block");
  });

  it("draws one phone tab bar: Home, Portfolio, Money and More, hidden from 768px", () => {
    expect(html.split('data-testid="account-bottom-tab-bar"')).toHaveLength(2);
    expect(html).toContain('aria-label="lax account shortcuts"');
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*>.*?More<\/span>/);
    expect(html).toContain("md:hidden");
    expect(html).toContain('data-testid="bottom-bar-space"');
  });

  it("has an Account navigation landmark with the seven destinations and the current one marked", () => {
    expect(html).toContain('<nav aria-label="Account"');
    for (const label of [
      "Home",
      "Personal details",
      "Security",
      "Portfolio",
      "Money",
      "Privacy",
      "Help",
    ]) {
      expect(html).toContain(label);
    }
    // The path is the Money page, so Money alone is current (in the rail and the phone tab bar).
    expect(html.split('href="/account/portfolio/money" aria-current="page"')).toHaveLength(3);
    expect(html).not.toContain('href="/account/portfolio" aria-current');
  });

  it("groups the menu under Your collection and Your account, as plain labels, in the rail", () => {
    for (const label of ["Your collection", "Your account"]) {
      expect(html.split(`>${label}</p>`)).toHaveLength(2);
      expect(html).not.toMatch(new RegExp(`<a[^>]*>[^<]*${label}`));
    }
    expect(html.indexOf("Your collection")).toBeLessThan(html.indexOf("Your account"));
  });

  it("offers the phone menu from a header button that closes at lg", () => {
    const button = html.match(/<button[^>]*aria-label="Open menu"[^>]*>/)?.[0] ?? "";
    expect(button).toContain("lg:hidden");
    expect(button).toContain('aria-haspopup="dialog"');
    expect(button).toContain('aria-expanded="false"');
  });

  it("wears the shared footer: the lockup, the other products, help, legal and who provides it", () => {
    expect(html).toContain("Page body");
    const footer = html.slice(html.indexOf('aria-labelledby="marketing-footer-heading"'));
    expect(footer).toContain('aria-label="lax account home"');
    for (const heading of ["lax products", "Help", "Legal"]) expect(footer).toContain(heading);
    expect(footer).toContain('href="https://lax.bid/privacy"');
    expect(footer).toContain('href="https://lax.bid/faq"');
    expect(footer).toContain('href="https://lax.bid/terms"');
    expect(footer).toContain('href="https://lax.bid/legal"');
    expect(footer).toContain('href="https://lax.bid/cookies"');
    for (const name of [
      "Legal and policies",
      "Terms",
      "Privacy notice",
      "Cookie policy",
      "Cookie settings",
    ])
      expect(footer).toContain(name);
    expect(footer).toContain("lax account is provided by London Auction Xchange LTD");
  });
});

describe("AccountFrame signed out", () => {
  const html = render(false);

  it("has no menu or phone menu button, and keeps the theme toggle on every screen size", () => {
    expect(html).not.toContain('<nav aria-label="Account"');
    expect(html).not.toContain('aria-label="Open menu"');
    expect(html).toContain('aria-label="Account menu"');
    expect(html).not.toContain("Account menu,");
    expect(html).toContain("Switch to dark theme");
    expect(html).not.toContain('class="hidden lg:block"');
  });
});

describe("AccountFrame gutters", () => {
  it("uses the page gutters of the other LAX products, stepping up at 768px and 1024px", () => {
    const html = render(true);
    expect(html).toContain("px-4 md:px-6 lg:px-10");
    expect(html).not.toContain("sm:px-6");
  });
});

describe("AccountFrame widths", () => {
  const frame = (width?: "narrow" | "wide") =>
    renderToStaticMarkup(
      <AccountFrame
        viewer={viewer}
        nav={buildAccountNav({ support })}
        products={buildProductBar(config)}
        support={support}
        {...(width ? { width } : {})}
      >
        <p>Body</p>
      </AccountFrame>,
    );

  it("uses the narrow column by default and the wide one when asked, both from PAGE_WIDTH", () => {
    expect(frame()).toContain(PAGE_WIDTH.narrow);
    expect(frame()).not.toContain(PAGE_WIDTH.wide);
    expect(frame("wide")).toContain(PAGE_WIDTH.wide);
  });
});

describe("AccountFrame back to product", () => {
  const base = {
    viewer,
    nav: [],
    products: buildProductBar(config),
    support,
    children: <p>Body</p>,
  };

  it("shows the link when a product is remembered", () => {
    const html = renderToStaticMarkup(
      <AccountFrame
        {...base}
        backToProduct={{ id: "shop", label: "Back to lax shop", href: "https://shop.lax.bid" }}
      />,
    );
    expect(html).toContain('href="https://shop.lax.bid"');
    expect(html).toContain("Back to lax shop");
  });

  it("shows nothing when no product is known", () => {
    expect(renderToStaticMarkup(<AccountFrame {...base} />)).not.toContain("Back to");
  });
});
