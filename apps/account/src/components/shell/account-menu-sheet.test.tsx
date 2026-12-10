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

const { AccountMenuSheet } = await import("./account-menu-sheet.client");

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
  initials: "AL",
};

function renderMenu(tabBar?: ReactNode) {
  return render(
    <>
      <AccountMenuSheet
        viewer={viewer}
        items={buildAccountNav({ support })}
        products={buildProductBar({
          bidPublicUrl: "https://lax.bid",
          laxArtPublicUrl: "https://lax.art",
          shopPublicUrl: "https://shop.lax.bid",
        })}
      />
      {tabBar}
    </>,
  );
}

function openFromHeader() {
  fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
  return screen.getByRole("dialog");
}

/** Radix starts listening for an outside press a tick after the drawer opens. */
const nextTick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AccountMenuSheet", () => {
  it("is a left drawer named by the person and described by their email", () => {
    renderMenu();
    const menu = openFromHeader();
    expect(menu.getAttribute("data-side")).toBe("left");
    const title = document.getElementById(menu.getAttribute("aria-labelledby") ?? "");
    const description = document.getElementById(menu.getAttribute("aria-describedby") ?? "");
    expect(title?.textContent).toBe("Ada Lovelace");
    expect(description?.textContent).toBe("ada@example.com");
  });

  it("holds the avatar, the menu in order, the other products and Sign out", () => {
    renderMenu();
    const menu = openFromHeader();
    expect(menu.textContent).toContain("AL");
    const links = [...menu.querySelectorAll('nav[aria-label="Account"] a')].map(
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
      "Help",
    ]);
    const current = menu.querySelector('nav[aria-label="Account"] [aria-current="page"]');
    expect(current?.textContent).toBe("Portfolio");
    expect(menu.querySelector('[data-testid="lax-family-menu-links"]')).not.toBeNull();
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(signOut.closest("form")?.getAttribute("action")).toBe("/api/auth/logout");
    expect(signOut.closest("form")?.parentElement?.className).toBe("mt-auto");
  });

  it("wires the header button to the drawer it opens", () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Open menu" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    const menu = openFromHeader();
    expect(trigger.getAttribute("aria-controls")).toBe(menu.id);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("closes from Escape, the scrim and a chosen destination", async () => {
    renderMenu();
    fireEvent.keyDown(openFromHeader(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openFromHeader();
    await nextTick();
    fireEvent.pointerDown(document.querySelector('[data-lax-motion="scrim"]') as HTMLElement);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openFromHeader();
    fireEvent.click(screen.getByRole("link", { name: "Security" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps focus inside while open and gives it back to the header button", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Open menu" });
    trigger.focus();
    const menu = openFromHeader();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("opens from the tab bar's More tab and gives focus back to it once the bar is live", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    renderMenu(
      <nav aria-label="lax account shortcuts" data-testid="tab-bar">
        <button type="button" onClick={openAccountMenu}>
          More
        </button>
      </nav>,
    );
    const more = screen.getByRole("button", { name: "More" });
    more.focus();
    fireEvent.click(more);
    const menu = screen.getByRole("dialog");
    // The bar is inert while a modal is open.
    const bar = screen.getByTestId("tab-bar");
    bar.setAttribute("inert", "");
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).not.toBe(more);
    bar.removeAttribute("inert");
    act(() => {
      for (const frame of frames.splice(0)) frame(0);
    });
    expect(document.activeElement).toBe(more);
  });
});
