import { DropdownMenuItem } from "@auction/ui/lax/menu-primitives";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { cutAccountEntryName } from "./account-entry-name.js";
import { MarketingAccountEntry } from "./marketing-account-entry.js";
import { LAX_ACCOUNT_MENU_LABEL } from "./marketing-account-menu.js";

function open(trigger: HTMLElement) {
  fireEvent.keyDown(trigger, { key: "Enter" });
}

const SIGNED_OUT = { signInHref: "/login", createAccountHref: "/register" };

describe("cutAccountEntryName", () => {
  it("keeps short names and cuts long ones at 12 characters", () => {
    expect(cutAccountEntryName("Mahmoud")).toBe("Mahmoud");
    expect(cutAccountEntryName("123456789012")).toBe("123456789012");
    expect(cutAccountEntryName("1234567890123")).toBe("123456789012…");
  });
});

describe("MarketingAccountEntry auth links", () => {
  it("renders Sign in and Create account through renderAuthLink when given", () => {
    render(
      <MarketingAccountEntry
        viewer={null}
        {...SIGNED_OUT}
        renderAuthLink={({ href, className, children }) => (
          <a href={href} className={className} data-plain="true">
            {children}
          </a>
        )}
      />,
    );
    open(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByRole("menuitem", { name: "Sign in" }).closest("a")).toHaveAttribute(
      "data-plain",
      "true",
    );
    expect(screen.getByRole("menuitem", { name: "Create account" }).closest("a")).toHaveAttribute(
      "data-plain",
      "true",
    );
  });
});

describe("MarketingAccountEntry signed out", () => {
  it("shows the person icon and the word Account", () => {
    render(<MarketingAccountEntry viewer={null} {...SIGNED_OUT} />);
    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toHaveTextContent("Account");
    expect(trigger.querySelector("svg")).not.toBeNull();
  });

  it("opens a menu with the family line, Sign in and Create account", () => {
    render(<MarketingAccountEntry viewer={null} {...SIGNED_OUT} />);
    open(screen.getByRole("button", { name: "Account menu" }));
    expect(
      screen.getByText("One lax account for lax art, lax shop and lax bid"),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("menuitem", { name: "Create account" })).toHaveAttribute(
      "href",
      "/register",
    );
  });

  it("makes Sign in the primary action", () => {
    render(<MarketingAccountEntry viewer={null} {...SIGNED_OUT} />);
    open(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByRole("menuitem", { name: "Sign in" })).toHaveClass("bg-cta-bg");
    expect(screen.getByRole("menuitem", { name: "Create account" })).not.toHaveClass("bg-cta-bg");
  });

  // The menu item's own text and fill classes would otherwise sit beside the button's, and the
  // stylesheet's order would decide: text the colour of the fill, in light and dark alike.
  it.each([
    ["the default link", undefined],
    [
      "a product's own link",
      ({ href, className, children }: { href: string; className: string; children: ReactNode }) => (
        <a href={href} className={className}>
          {children}
        </a>
      ),
    ],
  ])("keeps the call-to-action colours on Sign in with %s", (_, renderAuthLink) => {
    render(
      <MarketingAccountEntry
        viewer={null}
        {...SIGNED_OUT}
        {...(renderAuthLink ? { renderAuthLink } : {})}
      />,
    );
    open(screen.getByRole("button", { name: "Account menu" }));
    const classes = [...screen.getByRole("menuitem", { name: "Sign in" }).classList];
    // One text colour and one fill per state, with no theme variant beside them: light and dark
    // both come from the product's call-to-action tokens.
    expect(classes.filter((name) => /(^|:)text-/.test(name))).toEqual(["text-sm", "text-cta-on"]);
    expect(classes.filter((name) => /(^|:)bg-/.test(name))).toEqual([
      "bg-cta-bg",
      "focus:bg-cta-bg",
      "hover:focus:bg-[var(--color-cta-bg-hover,color-mix(in_srgb,var(--color-cta-bg)_82%,var(--color-cta-on)))]",
      "active:focus:bg-[var(--color-cta-bg-pressed,color-mix(in_srgb,var(--color-cta-bg)_70%,var(--color-cta-on)))]",
    ]);
    // Without an outline style the item's `outline-none` hides the keyboard ring.
    expect(classes).toContain("focus-visible:outline-solid");
    expect(classes).toContain("focus-visible:outline-2");
  });
});

describe("MarketingAccountEntry signed in", () => {
  const viewer = { displayName: "Bartholomew-Alexander Montgomery", email: "a@example.com" };

  it("names the button Account menu and the person's full name", () => {
    render(<MarketingAccountEntry viewer={viewer} {...SIGNED_OUT} />);
    expect(
      screen.getByRole("button", { name: "Account menu, Bartholomew-Alexander Montgomery" }),
    ).toBeInTheDocument();
  });

  it("names the button with the email when there is no name", () => {
    render(
      <MarketingAccountEntry
        viewer={{ displayName: " ", email: "sam@example.com" }}
        {...SIGNED_OUT}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Account menu, sam@example.com" }),
    ).toBeInTheDocument();
  });

  it("shows the avatar initials, the first name cut at 12 characters and a chevron", () => {
    render(<MarketingAccountEntry viewer={viewer} {...SIGNED_OUT} />);
    const trigger = screen.getByRole("button", { name: /Account menu/ });
    expect(trigger).toHaveTextContent("BM");
    expect(screen.getByTestId("account-entry-name")).toHaveTextContent("Bartholomew-…");
    expect(trigger.querySelectorAll("svg")).toHaveLength(1);
  });

  it("opens a whole menu body the product supplied when it has no shared menu", () => {
    render(
      <MarketingAccountEntry
        viewer={viewer}
        {...SIGNED_OUT}
        menuItems={<DropdownMenuItem>My bids</DropdownMenuItem>}
      />,
    );
    open(screen.getByRole("button", { name: /Account menu/ }));
    expect(screen.getByRole("menuitem", { name: "My bids" })).toBeInTheDocument();
    expect(screen.queryByText("Sign in")).toBeNull();
  });

  it("gives a product's own menu body the width its product asks for", () => {
    render(
      <MarketingAccountEntry
        viewer={viewer}
        {...SIGNED_OUT}
        width="w-[min(100vw-2rem,22rem)]"
        menuItems={<DropdownMenuItem>My bids</DropdownMenuItem>}
      />,
    );
    open(screen.getByRole("button", { name: /Account menu/ }));
    // A body wider than the shared menu's 16rem would be clipped (the menu hides overflow).
    expect(screen.getByRole("menu").className).toContain("22rem");
    expect(screen.getByRole("menu").className).not.toContain("16rem");
  });

  it("keeps the shared 16rem width by default", () => {
    render(<MarketingAccountEntry viewer={viewer} {...SIGNED_OUT} menuItems={<span>Rows</span>} />);
    open(screen.getByRole("button", { name: /Account menu/ }));
    expect(screen.getByRole("menu").className).toContain("16rem");
  });

  it("falls back to the email name and shows the attention dot on request", () => {
    render(
      <MarketingAccountEntry
        viewer={{ displayName: "", email: "sam@example.com" }}
        {...SIGNED_OUT}
        attention
      />,
    );
    expect(screen.getByTestId("account-entry-name")).toHaveTextContent("sam");
    expect(screen.getByTestId("account-entry-attention")).toBeInTheDocument();
  });

  it("draws the product's own trigger content and name in place of the avatar and first name", () => {
    render(
      <MarketingAccountEntry
        viewer={{ displayName: "Oliver Grant", email: "o@example.com" }}
        {...SIGNED_OUT}
        triggerLabel="Your accounts, acting as Northbank Gallery"
        triggerContent={<span>Northbank Gallery</span>}
      />,
    );
    const trigger = screen.getByRole("button", {
      name: "Your accounts, acting as Northbank Gallery",
    });
    expect(trigger).toHaveTextContent("Northbank Gallery");
    expect(screen.queryByTestId("account-entry-name")).toBeNull();
  });
});

describe("MarketingAccountEntry shared menu", () => {
  const viewer = { displayName: "Ana Silva", email: "ana@example.com" };
  const menu = {
    items: [
      { href: "/account/enquiries", label: "Enquiries" },
      { href: "/account/favourites", label: "Favourites" },
    ],
    productLinks: [
      { id: "art", href: "https://lax.art", label: "lax art", current: true },
      { id: "shop", href: "https://shop.example", label: "lax shop" },
    ],
    laxAccountHref: "https://account.example/account",
    logoutHref: "/api/auth/logout",
  };

  function openMenu() {
    render(<MarketingAccountEntry viewer={viewer} {...SIGNED_OUT} menu={menu} />);
    open(screen.getByRole("button", { name: "Account menu, Ana Silva" }));
  }

  it("shows who is signed in, the product's pages, other products, lax account, then Sign out", () => {
    openMenu();
    expect(screen.getByText("Ana Silva")).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByText("lax products")).toBeInTheDocument();
    const names = screen.getAllByRole("menuitem").map((item) => item.textContent);
    expect(names).toEqual(["Enquiries", "Favourites", "lax shop", "lax account", "Sign out"]);
  });

  it("links lax account with the same label in every product", () => {
    openMenu();
    expect(LAX_ACCOUNT_MENU_LABEL).toBe("lax account");
    expect(screen.getByRole("menuitem", { name: "lax account" })).toHaveAttribute(
      "href",
      "https://account.example/account",
    );
  });

  it("keeps lax account and Sign out when the product has no pages of its own", () => {
    render(
      <MarketingAccountEntry
        viewer={viewer}
        {...SIGNED_OUT}
        menu={{ laxAccountHref: "/lax", logoutHref: "/logout" }}
      />,
    );
    open(screen.getByRole("button", { name: "Account menu, Ana Silva" }));
    const names = screen.getAllByRole("menuitem").map((item) => item.textContent);
    expect(names).toEqual(["lax account", "Sign out"]);
    expect(screen.queryByText("lax products")).toBeNull();
  });

  it("leaves the lax account row out where the host product is lax account", () => {
    render(
      <MarketingAccountEntry
        viewer={viewer}
        {...SIGNED_OUT}
        menu={{ laxAccountHref: null, logoutHref: "/logout" }}
      />,
    );
    open(screen.getByRole("button", { name: "Account menu, Ana Silva" }));
    const names = screen.getAllByRole("menuitem").map((item) => item.textContent);
    expect(names).toEqual(["Sign out"]);
  });

  it("shows the avatar alone below 768px on request, still named", () => {
    render(<MarketingAccountEntry viewer={viewer} {...SIGNED_OUT} avatarOnlyOnPhone />);
    const button = screen.getByRole("button", { name: "Account menu, Ana Silva" });
    expect(button.className).toContain("max-md:min-w-11");
    expect(screen.getByTestId("account-entry-name").className).toContain("max-md:hidden");
    expect(button.querySelector("svg")?.getAttribute("class")).toContain("max-md:hidden");
  });

  it("signs out by posting the sign-out form", () => {
    const submit = vi.fn();
    const original = HTMLFormElement.prototype.requestSubmit;
    HTMLFormElement.prototype.requestSubmit = submit;
    try {
      openMenu();
      fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
      expect(submit).toHaveBeenCalledTimes(1);
      expect(document.querySelector('form[action="/api/auth/logout"]')).toHaveAttribute(
        "method",
        "post",
      );
    } finally {
      HTMLFormElement.prototype.requestSubmit = original;
    }
  });

  it("has no axe violations, closed and open", async () => {
    const axe = (await import("axe-core")).default;
    const options = {
      runOnly: {
        type: "tag" as const,
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
      rules: { "color-contrast": { enabled: false } },
    };
    render(<MarketingAccountEntry viewer={viewer} {...SIGNED_OUT} menu={menu} />);
    expect((await axe.run(document.body, options)).violations).toEqual([]);
    open(screen.getByRole("button", { name: "Account menu, Ana Silva" }));
    expect((await axe.run(document.body, options)).violations).toEqual([]);
  });
});
