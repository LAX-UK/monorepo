import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LayoutDashboard, Receipt, Users } from "lucide-react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";

// Radix sheets, dialogs, tooltips and menus keep positioning and focus loops running in jsdom.
// These stand-ins keep the open/close contract so the shell's own behaviour is what is tested.
vi.mock("@auction/ui/components/sheet", () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div data-testid="sheet">{children}</div> : null,
  SheetContent: ({
    children,
    "data-staff-ui": staffUi,
    "data-staff-product": staffProduct,
  }: {
    children: React.ReactNode;
    "data-staff-ui"?: string;
    "data-staff-product"?: string;
  }) => (
    <div data-testid="drawer" data-staff-ui={staffUi} data-staff-product={staffProduct}>
      {children}
    </div>
  ),
  SheetTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  SheetDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  SheetClose: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@auction/ui/components/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <dialog open>{children}</dialog> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));
vi.mock("@auction/ui/components/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => children,
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => children,
  TooltipContent: () => null,
}));
vi.mock("@auction/ui/components/dropdown-menu", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  return {
    DropdownMenu: Pass,
    DropdownMenuTrigger: Pass,
    DropdownMenuContent: () => null,
    DropdownMenuItem: Pass,
    DropdownMenuCheckboxItem: Pass,
    DropdownMenuLabel: Pass,
    DropdownMenuSeparator: () => null,
    DropdownMenuRadioGroup: Pass,
    DropdownMenuRadioItem: Pass,
  };
});
vi.mock("@auction/ui/components/command", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    Command: Pass,
    CommandInput: (props: { "aria-label"?: string }) => <input aria-label={props["aria-label"]} />,
    CommandList: Pass,
    CommandEmpty: () => null,
    CommandGroup: Pass,
    CommandItem: ({ children, onSelect }: { children: React.ReactNode; onSelect: () => void }) => (
      <div
        // biome-ignore lint/a11y/useSemanticElements: stands in for cmdk's item, which is a div with role option
        role="option"
        aria-selected={false}
        tabIndex={-1}
        onClick={onSelect}
        onKeyDown={onSelect}
      >
        {children}
      </div>
    ),
  };
});

const { StaffShell } = await import("./staff-shell.js");
const { STAFF_NAV_COOKIE } = await import("./nav-cookie.js");
const { PlainLink } = await import("@auction/ui/lax");

const product = {
  id: "lax-admin" as const,
  name: "lax admin",
  markName: "Admin",
  mark: "lax" as const,
  description: "Shop",
  href: "/",
};

function renderShell(
  pathname = "/orders/123",
  navigate: ReturnType<typeof vi.fn> & { rerenderAt?: (path: string) => void } = vi.fn(),
  {
    search,
    current = product,
  }: {
    search?: React.ComponentProps<typeof StaffShell>["search"];
    current?: {
      id: "lax-admin" | "bid-admin";
      name: string;
      description: string;
      href: string;
    };
  } = {},
) {
  const shell = (path: string) => (
    <StaffShell
      product={current}
      products={[current]}
      navGroups={[
        { id: "top", items: [{ href: "/overview", label: "Overview", icon: LayoutDashboard }] },
        {
          id: "shop",
          title: "Shop",
          items: [
            { href: "/orders", label: "Orders", icon: Receipt, count: 3, countTone: "attention" },
            { href: "/staff", label: "Staff", icon: Users },
            { href: "/refunds", label: "Refunds", icon: Receipt, count: 2, countTone: "warning" },
            { href: "/payouts", label: "Payouts", icon: Receipt, count: 5, countTone: "danger" },
            { href: "/notes", label: "Notes", icon: Receipt, count: 7 },
          ],
        },
      ]}
      pathname={path}
      Link={PlainLink}
      navigate={navigate}
      account={<span>Account</span>}
      {...(search ? { search } : {})}
    >
      <p>Page body</p>
    </StaffShell>
  );
  const view = render(shell(pathname));
  navigate.rerenderAt = (path: string) => view.rerender(shell(path));
  return navigate;
}

describe("StaffShell", () => {
  it("moves focus to the page after a route change, never on first paint", () => {
    const nav = renderShell("/orders");
    const main = screen.getByRole("main");
    expect(main).not.toHaveFocus();
    const link = screen.getAllByRole("link", { name: /Staff/ })[0] as HTMLElement;
    link.focus();
    nav.rerenderAt?.("/staff");
    expect(main).toHaveFocus();
  });

  it("leaves focus alone when it is already inside the page", () => {
    const nav = renderShell("/orders");
    const main = screen.getByRole("main");
    const inner = document.createElement("button");
    main.append(inner);
    inner.focus();
    nav.rerenderAt?.("/staff");
    expect(inner).toHaveFocus();
  });

  it("moves focus to the page when it was on the body", () => {
    const nav = renderShell("/orders");
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.body).toHaveFocus();
    nav.rerenderAt?.("/staff");
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("leaves focus in a field outside the page", () => {
    const nav = renderShell("/orders");
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    nav.rerenderAt?.("/staff");
    expect(input).toHaveFocus();
    input.remove();
  });

  it("leaves focus inside an open dialog", () => {
    const nav = renderShell("/orders");
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const button = document.createElement("button");
    dialog.append(button);
    document.body.append(dialog);
    button.focus();
    nav.rerenderAt?.("/staff");
    expect(button).toHaveFocus();
    dialog.remove();
  });

  it("has one main landmark, a skip link and the active page marked", () => {
    renderShell();
    expect(screen.getByRole("main")).toHaveTextContent("Page body");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#main-content",
    );
    const nav = screen.getAllByRole("navigation", { name: "Main" })[0] as HTMLElement;
    expect(within(nav).getByRole("link", { name: /Orders/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: /Orders/ })).toHaveTextContent("3 waiting");
    expect(within(nav).getByRole("list", { name: "Shop" })).toBeInTheDocument();
  });

  it("gives each nav count its tone and says what it means in words", () => {
    renderShell();
    const nav = screen.getAllByRole("navigation", { name: "Main" })[0] as HTMLElement;
    const toneOf = (name: RegExp) =>
      within(nav)
        .getByRole("link", { name })
        .querySelector("[data-tone]")
        ?.getAttribute("data-tone");
    expect(toneOf(/Orders/)).toBe("attention");
    expect(toneOf(/Refunds/)).toBe("warning");
    expect(toneOf(/Payouts/)).toBe("danger");
    expect(toneOf(/Notes/)).toBe("neutral");
    expect(within(nav).getByRole("link", { name: /Refunds/ })).toHaveTextContent("2 waiting");
    expect(within(nav).getByRole("link", { name: /Payouts/ })).toHaveTextContent("5 overdue");
    expect(within(nav).getByRole("link", { name: /Payouts/ })).not.toHaveTextContent("5 waiting");
  });

  it("collapses the nav and remembers it in a cookie", () => {
    renderShell();
    const toggle = screen.getByRole("button", { name: "Collapse navigation" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Expand navigation" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(document.cookie).toContain(`${STAFF_NAV_COOKIE}=collapsed`);
  });

  it("collapses and expands from the keyboard, switching the width at once instead of animating it", async () => {
    const user = userEvent.setup();
    renderShell();
    const column = document.querySelector("[data-staff-shell] aside")?.parentElement as HTMLElement;
    // No width (layout) transition; the width is a class that switches at once (TCM-22).
    expect(column.className).not.toMatch(/transition/);
    expect(column).toHaveClass("w-60");
    // First paint shows the nav as it is: nothing fades in before the person toggles it.
    expect(column).not.toHaveAttribute("data-staff-nav-motion");

    const toggle = screen.getByRole("button", { name: "Collapse navigation" });
    toggle.focus();
    await user.keyboard("{Enter}");
    const expand = screen.getByRole("button", { name: "Expand navigation" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(expand).toHaveFocus();
    expect(column).toHaveClass("w-14");
    expect(column).toHaveAttribute("data-staff-nav-motion", "");
    const rail = within(column).getByRole("navigation", { name: "Main" });
    expect(within(rail).getByRole("link", { name: /Orders/ })).toBeInTheDocument();
    expect(rail.querySelector("[data-staff-nav-reveal]")).toBeNull();

    await user.keyboard(" ");
    expect(screen.getByRole("button", { name: "Collapse navigation" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(column).toHaveClass("w-60");
    expect(document.cookie).toContain(`${STAFF_NAV_COOKIE}=expanded`);
    // The names that come back are the ones the stylesheet fades in (opacity only).
    const names = Array.from(column.querySelectorAll("[data-staff-nav-reveal]")).map(
      (el) => el.textContent,
    );
    expect(names).toEqual(expect.arrayContaining(["Admin", "Shop", "Overview", "Orders", "3"]));
  });

  it("opens search with ⌘K and Ctrl+K and goes to a page from it", async () => {
    const navigate = renderShell();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("textbox", { name: "Search pages" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("option", { name: /Staff/ }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/staff"));
    fireEvent.keyDown(window, { key: "K", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("promises records only when the app searches them", () => {
    renderShell("/orders/123", vi.fn(), { search: async () => [] });
    expect(screen.getByRole("button", { name: "Search pages and records" })).toHaveTextContent(
      "Search pages and records…",
    );
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("textbox", { name: "Search pages and records" }),
    ).toBeInTheDocument();
  });

  it("says pages, not records, when there is no record search", () => {
    renderShell();
    const trigger = screen.getByRole("button", { name: "Search pages" });
    // Label in Name: the visible text is the name, plus an ellipsis.
    expect(trigger).toHaveTextContent("Search pages…");
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(
      within(screen.getByRole("dialog")).getByRole("textbox", { name: "Search pages" }),
    ).toBeInTheDocument();
  });

  it("opens the nav drawer from the menu button on small screens", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByTestId("sheet")).toHaveTextContent("lax admin navigation");
  });

  it("carries Bid's product into the phone drawer, so its active-nav bar is navy there too", () => {
    const bid = {
      id: "bid-admin" as const,
      name: "Bid admin",
      markName: "Bid admin",
      mark: "bid" as const,
      description: "Bid",
      href: "/admin",
    };
    renderShell("/orders/123", vi.fn(), { current: bid });
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    const drawer = screen.getByTestId("drawer");
    expect(drawer).toHaveAttribute("data-staff-ui", "");
    expect(drawer).toHaveAttribute("data-staff-product", "bid");
    expect(document.querySelector("[data-staff-shell]")).toHaveAttribute(
      "data-staff-product",
      "bid",
    );
  });

  it("marks lax admin's drawer as lax admin, which has no accent", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByTestId("drawer")).toHaveAttribute("data-staff-product", "lax-admin");
  });
});
