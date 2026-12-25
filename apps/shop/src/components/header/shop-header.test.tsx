/** @vitest-environment jsdom */
import { withShopMenuAsides } from "@/components/header/merge-shop-menu-asides";
import { buildShopDesktopMenuSections } from "@/components/header/shop-desktop-sections";
import { ShopHeaderClient } from "@/components/header/shop-header.client";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/artworks",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("ShopHeaderClient phone menu", () => {
  afterEach(cleanup);

  it("lists the basket with its count and the signed-in orders page", () => {
    render(
      <ShopHeaderClient
        account={{ kind: "guest", loginHref: "/login", registerHref: "/register" }}
        basketCount={3}
        merchandiseEnabled={false}
        desktopSections={buildShopDesktopMenuSections(false)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const nav = within(screen.getByRole("dialog")).getByRole("navigation", {
      name: "Shop shortcuts",
    });
    const basket = within(nav).getByRole("link", { name: "Basket 3 items" });
    expect(basket.getAttribute("href")).toBe("/basket");
    expect(within(nav).getByRole("link", { name: "Orders" }).getAttribute("href")).toBe(
      "/account/orders",
    );
  });

  it("keeps the phone menu names only while the desktop panels carry the tiles", () => {
    const navData = {
      artists: ["A", "B", "C"].map((name) => ({ name, href: `/artists/${name}`, imageUrl: null })),
      categories: [{ label: "Prints", href: "/categories/prints" }],
    };
    render(
      <ShopHeaderClient
        account={{ kind: "guest", loginHref: "/login", registerHref: "/register" }}
        basketCount={0}
        merchandiseEnabled={false}
        navData={navData}
        desktopSections={withShopMenuAsides(buildShopDesktopMenuSections(false, navData), {
          editions: <div data-testid="editions-tiles">tiles</div>,
          artists: <div data-testid="artists-tiles">tiles</div>,
        })}
      />,
    );
    // On desktop, opening Editions shows its tiles beside the browse links.
    fireEvent.click(screen.getByRole("button", { name: "Editions" }));
    expect(screen.getByTestId("editions-tiles")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Available now" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Prints" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const drawer = within(screen.getByRole("dialog"));
    expect(drawer.queryByTestId("editions-tiles")).toBeNull();
    expect(drawer.queryByTestId("artists-tiles")).toBeNull();
    fireEvent.click(drawer.getByRole("button", { name: /Editions/ }));
    expect(drawer.getByRole("link", { name: "Prints" })).toBeTruthy();
  });
});
