import { describe, expect, it } from "vitest";
import {
  ACCOUNT_MENU_SECTION_ORDER,
  type AccountMenuInput,
  LAX_ACCOUNT_MENU_LABEL,
  accountMenuIdentityLines,
  buildAccountMenuSections,
  insertAccountMenuSlots,
} from "./account-menu-model.js";

const INPUT: AccountMenuInput = {
  displayName: " Ada Lovelace ",
  email: "ada@example.com",
  productLinks: [{ href: "/orders", label: "Your orders" }],
  laxAccountHref: "https://account.example.com",
  logoutHref: "/api/auth/logout",
};

describe("buildAccountMenuSections", () => {
  it("always returns the five sections in the fixed order", () => {
    expect(buildAccountMenuSections(INPUT).map((s) => s.id)).toEqual([
      "identity",
      "product",
      "directory",
      "lax-account",
      "sign-out",
    ]);
    expect(ACCOUNT_MENU_SECTION_ORDER).toHaveLength(5);
  });

  it("keeps every section when the product has no pages", () => {
    const { productLinks: _omit, ...bare } = INPUT;
    const sections = buildAccountMenuSections(bare);
    expect(sections.map((s) => s.id)).toEqual(ACCOUNT_MENU_SECTION_ORDER);
    expect(sections[1]).toEqual({ id: "product", links: [] });
  });

  it("trims the name and names the last row Sign out", () => {
    const [identity, , , , signOut] = buildAccountMenuSections(INPUT);
    expect(identity).toMatchObject({ name: "Ada Lovelace" });
    expect(signOut).toEqual({ id: "sign-out", label: "Sign out", href: "/api/auth/logout" });
  });
});

describe("directory and lax account", () => {
  it("leaves the current product out and opens every other one as an external link", () => {
    const sections = buildAccountMenuSections({
      ...INPUT,
      directory: [
        { id: "art", href: "https://art.example.com", label: "lax art", current: true },
        { id: "shop", href: "https://shop.example.com", label: "lax shop" },
      ],
    });
    expect(sections[2]).toEqual({
      id: "directory",
      label: "LAX products",
      links: [{ href: "https://shop.example.com", label: "lax shop", external: true }],
    });
  });

  it("names lax account itself; a caller gives only where it opens", () => {
    const [, , , account] = buildAccountMenuSections(INPUT);
    expect(account).toEqual({
      id: "lax-account",
      link: { href: INPUT.laxAccountHref, label: LAX_ACCOUNT_MENU_LABEL, external: true },
    });
  });
});

describe("insertAccountMenuSlots", () => {
  const sections = buildAccountMenuSections(INPUT);

  it("changes nothing without slots", () => {
    expect(insertAccountMenuSlots(sections, [])).toEqual(sections);
  });

  it("puts switch-account straight after who you are and moves nothing else", () => {
    const entries = insertAccountMenuSlots(sections, ["switch-account"]);
    expect(entries.map((e) => (e.id === "slot" ? e.slot : e.id))).toEqual([
      "identity",
      "switch-account",
      "product",
      "directory",
      "lax-account",
      "sign-out",
    ]);
    expect(entries.filter((e) => e.id !== "slot")).toEqual(sections);
  });
});

describe("accountMenuIdentityLines", () => {
  it("shows name over email, or the email alone when there is no name", () => {
    const [named] = buildAccountMenuSections(INPUT);
    const [unnamed] = buildAccountMenuSections({ ...INPUT, displayName: "  " });
    expect(accountMenuIdentityLines(named as never)).toEqual({
      primary: "Ada Lovelace",
      secondary: "ada@example.com",
    });
    expect(accountMenuIdentityLines(unnamed as never)).toEqual({
      primary: "ada@example.com",
      secondary: null,
    });
  });
});
