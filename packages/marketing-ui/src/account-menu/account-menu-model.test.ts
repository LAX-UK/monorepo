import { describe, expect, it } from "vitest";
import {
  ACCOUNT_MENU_SECTION_ORDER,
  type AccountMenuInput,
  accountMenuIdentityLines,
  buildAccountMenuSections,
  insertAccountMenuSlots,
} from "./account-menu-model.js";

const INPUT: AccountMenuInput = {
  displayName: " Ada Lovelace ",
  email: "ada@example.com",
  productLinks: [{ href: "/orders", label: "Your orders" }],
  laxAccount: { href: "https://account.example.com", label: "lax account" },
  logoutHref: "/api/auth/logout",
};

describe("buildAccountMenuSections", () => {
  it("always returns the four sections in the fixed order", () => {
    expect(buildAccountMenuSections(INPUT).map((s) => s.id)).toEqual([
      "identity",
      "product",
      "lax-account",
      "sign-out",
    ]);
    expect(ACCOUNT_MENU_SECTION_ORDER).toHaveLength(4);
  });

  it("keeps all four when the product has no pages", () => {
    const { productLinks: _omit, ...bare } = INPUT;
    const sections = buildAccountMenuSections(bare);
    expect(sections.map((s) => s.id)).toEqual(ACCOUNT_MENU_SECTION_ORDER);
    expect(sections[1]).toEqual({ id: "product", links: [] });
  });

  it("trims the name and names the last row Sign out", () => {
    const [identity, , , signOut] = buildAccountMenuSections(INPUT);
    expect(identity).toMatchObject({ name: "Ada Lovelace" });
    expect(signOut).toEqual({ id: "sign-out", label: "Sign out", href: "/api/auth/logout" });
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
