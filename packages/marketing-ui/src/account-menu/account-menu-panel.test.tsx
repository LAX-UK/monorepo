import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@auction/ui/components/dropdown-menu";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AccountMenuPanel, type AccountMenuPanelProps } from "./account-menu-panel.js";

const PROPS: AccountMenuPanelProps = {
  displayName: "Ada Lovelace",
  email: "ada@example.com",
  productLinks: [
    { href: "/orders", label: "Your orders" },
    { href: "/favourites", label: "Favourites" },
  ],
  laxAccountHref: "https://account.example.com",
  logoutHref: "/api/auth/logout",
};

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map(
    (v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.failureSummary).join("|")}`,
  );
}

function renderedMenuWithoutSlots() {
  cleanup();
  return renderOpen();
}

function renderOpen(props: Partial<AccountMenuPanelProps> = {}) {
  render(
    <DropdownMenu open modal={false}>
      <DropdownMenuTrigger>Account menu</DropdownMenuTrigger>
      <DropdownMenuContent aria-label="Account menu">
        <AccountMenuPanel {...PROPS} {...props} />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  return screen.getByRole("menu");
}

describe("AccountMenuPanel", () => {
  it("draws a false or empty slot as nothing: no empty group, no stray rule", () => {
    const menu = renderOpen({ slots: { "switch-account": false as unknown as never } });
    expect(within(menu).queryAllByRole("separator")).toHaveLength(
      within(renderedMenuWithoutSlots()).queryAllByRole("separator").length,
    );
  });

  it("draws the other LAX products under their own heading", () => {
    const menu = renderOpen({
      directory: [
        { id: "shop", href: "https://shop.example.com", label: "lax shop" },
        { id: "art", href: "https://art.example.com", label: "lax art", current: true },
      ],
    });
    expect(within(menu).getByText("LAX products")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "lax shop" })).toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: "lax art" })).not.toBeInTheDocument();
  });

  it("draws who you are, the product's pages, lax account, then Sign out", () => {
    const menu = renderOpen();
    expect(within(menu).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(within(menu).getByText("ada@example.com")).toBeInTheDocument();
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Your orders", "Favourites", "lax account", "Sign out"]);
  });

  it("opens lax account as a plain anchor and keeps pages as links", () => {
    renderOpen();
    expect(screen.getByRole("menuitem", { name: "lax account" })).toHaveAttribute(
      "href",
      "https://account.example.com",
    );
    expect(screen.getByRole("menuitem", { name: "Your orders" })).toHaveAttribute(
      "href",
      "/orders",
    );
  });

  it("leaves out the pages group and its rule when the product has none", () => {
    const menu = renderOpen({ productLinks: [] });
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(2);
    expect(within(menu).getAllByRole("separator")).toHaveLength(2);
  });

  it("draws a slot right under who you are", () => {
    const menu = renderOpen({
      slots: { "switch-account": <DropdownMenuItem>Switch account</DropdownMenuItem> },
    });
    const text = menu.textContent ?? "";
    expect(text.indexOf("ada@example.com")).toBeLessThan(text.indexOf("Switch account"));
    expect(text.indexOf("Switch account")).toBeLessThan(text.indexOf("Your orders"));
  });

  it("draws no slot when none is given", () => {
    const menu = renderOpen();
    expect(menu.textContent).not.toContain("Switch account");
  });

  it("calls onNavigate when a page is chosen", () => {
    const onNavigate = vi.fn();
    renderOpen({ onNavigate });
    fireEvent.click(screen.getByRole("menuitem", { name: "Favourites" }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it("posts the hidden form to the logout route on Sign out", () => {
    renderOpen();
    const form = document.querySelector("form") as HTMLFormElement;
    const submit = vi.fn();
    form.requestSubmit = submit;
    expect(form).toHaveAttribute("action", "/api/auth/logout");
    expect(form).toHaveAttribute("method", "post");
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const menu = renderOpen({
      slots: { "switch-account": <DropdownMenuItem>Switch account</DropdownMenuItem> },
    });
    expect(await axeViolations(menu)).toEqual([]);
  });
});
