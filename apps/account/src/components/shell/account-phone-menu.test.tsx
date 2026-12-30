// @vitest-environment jsdom
import { buildAccountNav, buildProductBar } from "@/server/domain/account-nav.vm";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openAccountMenu } from "./account-menu-events";

vi.mock("next/navigation", () => ({ usePathname: () => "/account/portfolio" }));
// A client-side link: following it calls onClick and stays on the page (jsdom cannot navigate).
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...props
  }: {
    href: string;
    children: ReactNode;
    onClick?: () => void;
  }) => (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
}));

const { AccountPhoneMenu } = await import("./account-phone-menu.client");

const support = {
  helpCentre: "https://lax.bid/faq",
  contact: "https://lax.bid/contact",
  terms: "https://lax.bid/terms",
  privacyPolicy: "https://lax.bid/privacy",
  legalIndex: "https://lax.bid/legal",
  cookies: "https://lax.bid/cookies",
};

function renderMenu() {
  return render(
    <AccountPhoneMenu
      items={buildAccountNav({ support })}
      products={buildProductBar({
        bidPublicUrl: "https://lax.bid",
        laxArtPublicUrl: "https://lax.art",
        shopPublicUrl: "https://shop.lax.bid",
      })}
    />,
  );
}

function openFromHeader() {
  fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
  return screen.getByRole("dialog");
}

/** Radix starts listening for an outside press a tick after the dialog opens. */
const nextTick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AccountPhoneMenu", () => {
  it("holds the other products, the destinations in order and the theme toggle", () => {
    renderMenu();
    const menu = openFromHeader();
    expect(menu.querySelector('[data-testid="lax-family-menu-links"]')).not.toBeNull();
    const links = [...menu.querySelectorAll('nav[aria-label="Main"] a')].map(
      (link) => link.textContent,
    );
    expect(links).toEqual([
      "Home",
      "Portfolio",
      "Money",
      "Personal details",
      "Security",
      "Email alerts",
      "Privacy",
    ]);
    // Help sits in the kit's help block, as in the other products' phone menus.
    expect(
      [...menu.querySelectorAll('nav[aria-label="Help"] a')].map((link) => link.textContent),
    ).toEqual(["Help"]);
    expect(menu.querySelector('nav[aria-label="Main"] [aria-current="page"]')?.textContent).toBe(
      "Portfolio",
    );
    expect(menu.querySelector('[data-testid="phone-menu-theme"]')?.textContent).toContain("Theme");
  });

  it("names its button Open menu, then Close menu while it is open", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Open menu" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    openFromHeader();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-label")).toBe("Close menu");
  });

  it("closes from Escape, the Close button and a chosen destination", async () => {
    renderMenu();
    fireEvent.keyDown(openFromHeader(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openFromHeader();
    fireEvent.click(screen.getAllByRole("button", { name: "Close menu" })[0] as HTMLElement);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openFromHeader();
    await nextTick();
    fireEvent.click(screen.getByRole("link", { name: "Security" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("gives focus back to what asked for the menu once it closes", async () => {
    render(
      <>
        <button type="button">More</button>
        <AccountPhoneMenu items={buildAccountNav({ support })} products={[]} />
      </>,
    );
    const more = screen.getByRole("button", { name: "More" });
    more.focus();
    act(() => openAccountMenu());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more));
  });

  it("opens when the tab bar's More tab asks for it", () => {
    renderMenu();
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => openAccountMenu());
    expect(screen.getByRole("dialog")).not.toBeNull();
  });
});
