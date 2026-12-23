import { BID_MARK } from "@auction/branding/bid-mark";
import { LAX_MARK } from "@auction/branding/lax-mark";
import { render, screen, within } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";

// Radix menus position and trap focus in jsdom. These stand-ins render the trigger and the open
// list so the switcher's own decision, which tools to list, is what is tested.
vi.mock("@auction/ui/components/dropdown-menu", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  return {
    DropdownMenu: Pass,
    DropdownMenuTrigger: ({
      children,
      "aria-label": label,
    }: { children?: React.ReactNode; "aria-label"?: string }) => (
      <span aria-label={label}>{children}</span>
    ),
    DropdownMenuContent: ({ children }: { children?: React.ReactNode }) => (
      <ul aria-label="Staff tools menu">{children}</ul>
    ),
    DropdownMenuItem: ({ children }: { children?: React.ReactNode }) => <li>{children}</li>,
    DropdownMenuLabel: Pass,
    DropdownMenuCheckboxItem: Pass,
    DropdownMenuRadioGroup: Pass,
    DropdownMenuRadioItem: Pass,
    DropdownMenuSeparator: () => null,
  };
});
vi.mock("@auction/ui/components/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => children,
  TooltipContent: () => null,
}));

const { ProductMark, ProductSwitcher } = await import("./product-switcher.js");
const { buildStaffProducts } = await import("./staff-products.js");

const hrefs = { "bid-admin": "https://bid.example.test/admin", "lax-admin": "/" };

describe("ProductSwitcher with the tools a person can open", () => {
  it("is a plain heading when the other tool is not accessible", () => {
    const products = buildStaffProducts({ current: "lax-admin", accessible: [], hrefs });
    render(<ProductSwitcher current={products[0] as never} products={products} />);

    expect(screen.getByText("lax admin")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Switch staff tool/)).not.toBeInTheDocument();
    expect(screen.queryByText("Bid admin")).not.toBeInTheDocument();
  });

  it("lists both tools, marking the current one, when the other is accessible", () => {
    const products = buildStaffProducts({
      current: "lax-admin",
      accessible: ["bid-admin"],
      hrefs,
    });
    const current = products.find((p) => p.id === "lax-admin");
    render(<ProductSwitcher current={current as never} products={products} />);

    expect(screen.getByLabelText("lax admin. Switch staff tool")).toBeInTheDocument();
    const menu = screen.getByRole("list", { name: "Staff tools menu" });
    expect(within(menu).getByRole("link", { name: /Bid admin/ })).toHaveAttribute(
      "href",
      "https://bid.example.test/admin",
    );
    expect(within(menu).getByRole("link", { name: /lax admin/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

function productFor(id: "bid-admin" | "lax-admin") {
  const products = buildStaffProducts({ current: id, accessible: [], hrefs });
  const product = products[0];
  if (!product) throw new Error("product missing");
  return product;
}

describe("ProductMark in the switcher", () => {
  it("sets Bid admin's name beside its mark at 18px, in plain ink", () => {
    const bid = productFor("bid-admin");
    render(<ProductSwitcher current={bid} products={[bid]} />);

    const name = screen.getByText("Bid admin", { selector: "[aria-hidden]" });
    expect(name).toHaveClass("text-staff-fg");
    expect(name.className).not.toMatch(/accent/);
    expect(screen.getByTestId("staff-mark")).toHaveAttribute("height", "18");
  });

  it("draws Bid's own mark for Bid admin and the plain LAX mark for lax admin", () => {
    const bid = productFor("bid-admin");
    const { unmount } = render(<ProductMark product={bid} />);
    const bidMark = screen.getByTestId("staff-mark");
    expect(bidMark).toHaveAttribute("data-mark", "bid");
    expect(bidMark).toHaveAttribute("viewBox", BID_MARK.viewBox);
    unmount();

    render(<ProductMark product={productFor("lax-admin")} />);
    const laxMark = screen.getByTestId("staff-mark");
    expect(laxMark).toHaveAttribute("data-mark", "lax");
    expect(laxMark).toHaveAttribute("viewBox", LAX_MARK.viewBox);
  });

  it("names lax admin 'Admin' visibly, because the mark already says LAX, and keeps the full accessible name", () => {
    const lax = productFor("lax-admin");
    render(<ProductSwitcher current={lax} products={[lax]} />);

    expect(screen.getByText("Admin", { selector: "[aria-hidden]" })).toBeInTheDocument();
    expect(screen.getByText("lax admin")).toHaveClass("sr-only");
  });

  it("draws the strokes in the text colour, so dark mode needs no colour of its own", () => {
    const bid = productFor("bid-admin");
    render(<ProductSwitcher current={bid} products={[bid]} />);

    const mark = screen.getByTestId("staff-mark");
    expect(mark).toHaveClass("text-staff-fg");
    expect(mark.querySelector("g")).toHaveAttribute("fill", "currentColor");
  });

  it("names the switcher trigger by the tool's full name", () => {
    const products = buildStaffProducts({
      current: "bid-admin",
      accessible: ["lax-admin"],
      hrefs,
    });
    const bid = products[0];
    if (!bid) throw new Error("product missing");
    render(<ProductSwitcher current={bid} products={products} />);

    expect(screen.getByLabelText("Bid admin. Switch staff tool")).toBeInTheDocument();
  });

  it("shows the mark alone, 14px tall, when the rail is collapsed", () => {
    const bid = productFor("bid-admin");
    render(<ProductSwitcher current={bid} products={[bid]} collapsed />);

    expect(screen.queryByText("Bid admin", { selector: "[aria-hidden]" })).not.toBeInTheDocument();
    expect(screen.getByTestId("staff-mark")).toHaveAttribute("height", "14");
  });
});

describe("ProductMark sizes", () => {
  it("is 15px tall on the phone bar and does not take part in the nav's fade-in", () => {
    const bid = productFor("bid-admin");
    const { container } = render(<ProductMark product={bid} size="bar" />);

    expect(screen.getByTestId("staff-mark")).toHaveAttribute("height", "15");
    expect(screen.getByText("Bid admin", { selector: "[aria-hidden]" })).toBeInTheDocument();
    expect(container.querySelector("[data-staff-nav-reveal]")).toBeNull();
  });

  it("marks the sidebar's hairline and name for the fade-in", () => {
    const bid = productFor("bid-admin");
    const { container } = render(<ProductMark product={bid} />);

    expect(container.querySelectorAll("[data-staff-nav-reveal]")).toHaveLength(2);
  });
});
