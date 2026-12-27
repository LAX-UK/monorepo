// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AccountHeaderEntry } from "./account-header-entry.client";

afterEach(cleanup);

/** Radix opens its menu on a key press on the trigger (a click needs a pointer in jsdom). */
function open(name: string) {
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });
}

const viewer = { displayName: "Ada Lovelace", name: "Ada Lovelace", email: "ada@example.com" };

describe("AccountHeaderEntry signed in", () => {
  it("is named Account menu, {name}, with the kit avatar and first name", () => {
    render(<AccountHeaderEntry viewer={viewer} />);
    const button = screen.getByRole("button", { name: "Account menu, Ada Lovelace" });
    expect(button.querySelector('[data-slot="lax-avatar"]')?.textContent).toBe("AL");
    expect(button.textContent).toContain("Ada");
    expect(screen.getByText("Ada").className).toContain("max-md:hidden");
  });

  it("opens the shared menu: who, then Sign out as a post, with no row back to lax account", () => {
    render(<AccountHeaderEntry viewer={viewer} />);
    open("Account menu, Ada Lovelace");
    expect(screen.getByText("ada@example.com")).not.toBeNull();
    expect(screen.queryByRole("menuitem", { name: "lax account" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).not.toBeNull();
    expect(document.querySelector('form[action="/api/auth/logout"][method="post"]')).not.toBeNull();
  });
});

describe("AccountHeaderEntry signed out", () => {
  it("offers Sign in and Create account as plain links to the sign-in route", () => {
    render(<AccountHeaderEntry viewer={null} />);
    open("Account menu");
    for (const name of ["Sign in", "Create account"]) {
      const link = screen.getByRole("menuitem", { name });
      expect(link.getAttribute("href")).toBe("/api/auth/login?returnTo=/account");
    }
  });
});
