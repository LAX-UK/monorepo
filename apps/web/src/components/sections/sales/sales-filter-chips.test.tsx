import { SalesFilterChips } from "@/components/sections/sales/sales-filter-chips";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    scroll: _scroll,
    ...rest
  }: { href: string; children: React.ReactNode; scroll?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const base = {
  tab: "upcoming" as const,
  location: "all" as const,
  sort: "startAsc" as const,
  view: "grid" as const,
};

describe("SalesFilterChips", () => {
  it("names the group on the chip until a way to bid is chosen", () => {
    render(<SalesFilterChips state={{ ...base, deliveryMode: "all" }} categories={[]} />);
    expect(screen.getByRole("button", { name: "How you can bid" })).toBeInTheDocument();
  });

  it("shows the chosen way on the chip", () => {
    render(<SalesFilterChips state={{ ...base, deliveryMode: "onsite" }} categories={[]} />);
    expect(screen.getByRole("button", { name: "In the room" })).toBeInTheDocument();
  });

  it("lists the two ways to bid in the menu, with the Online note", async () => {
    render(<SalesFilterChips state={{ ...base, deliveryMode: "all" }} categories={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "How you can bid" }));
    const online = await screen.findByRole("menuitem", { name: /^Online/ });
    expect(online).toHaveTextContent("Includes sales on ATG");
    expect(online).toHaveAttribute("href", "/sales?tab=upcoming&delivery=online");
    const room = screen.getByRole("menuitem", { name: "In the room" });
    expect(room).toHaveAttribute("href", "/sales?tab=upcoming&delivery=onsite");
    expect(screen.queryByText("In the room and online")).toBeNull();
  });
});
