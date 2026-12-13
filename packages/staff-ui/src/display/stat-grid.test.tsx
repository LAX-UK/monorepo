import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatGrid } from "./stat-grid.js";

const ITEMS = [
  { id: "open", label: "Open", value: "12" },
  { id: "overdue", label: "Overdue", value: "3", hint: "1 over 30 days" },
  { id: "paid", label: "Paid", value: "48" },
];

describe("StatGrid", () => {
  it("is a labelled region holding one cell per stat", () => {
    render(<StatGrid label="Invoice figures" items={ITEMS} />);
    const region = screen.getByRole("region", { name: "Invoice figures" });
    expect(region).toHaveTextContent("Open");
    expect(region).toHaveTextContent("Overdue");
    expect(region).toHaveTextContent("1 over 30 days");
    expect(region).toHaveTextContent("48");
  });

  it("sizes the columns to the stats, so there is no empty cell", () => {
    const { container, rerender } = render(<StatGrid label="Figures" items={ITEMS} />);
    expect(container.querySelector(".md\\:grid-cols-3")).not.toBeNull();
    rerender(<StatGrid label="Figures" items={ITEMS.slice(0, 2)} />);
    expect(container.querySelector(".md\\:grid-cols-2")).not.toBeNull();
    rerender(
      <StatGrid
        label="Figures"
        items={[...ITEMS, ...ITEMS.map((i) => ({ ...i, id: `${i.id}-b` }))]}
      />,
    );
    expect(container.querySelector(".md\\:grid-cols-4")).not.toBeNull();
  });

  it("honours explicit columns and one column on a phone", () => {
    const { container } = render(
      <StatGrid label="Figures" items={ITEMS} columns={2} narrowColumns={1} />,
    );
    expect(container.querySelector(".md\\:grid-cols-2.grid-cols-1")).not.toBeNull();
  });

  it("shows the period caption only when given", () => {
    const { rerender } = render(<StatGrid label="Figures" items={ITEMS} />);
    expect(screen.queryByText("Last 30 days")).toBeNull();
    rerender(<StatGrid label="Figures" items={ITEMS} period="Last 30 days" />);
    expect(screen.getByText("Last 30 days")).toBeInTheDocument();
  });

  it("renders an empty value as its placeholder, not as a number", () => {
    render(
      <StatGrid
        label="Figures"
        items={[
          { id: "a", label: "Reserve", value: null, emptyText: "Not set" },
          { id: "b", label: "Estimate", value: "£1,200" },
        ]}
      />,
    );
    expect(screen.getByText("Not set")).toBeInTheDocument();
    expect(screen.getByText("£1,200")).toBeInTheDocument();
  });
});
