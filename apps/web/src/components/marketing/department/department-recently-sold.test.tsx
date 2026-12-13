import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentRecentlySold } from "./department-recently-sold";

vi.mock("@/components/analytics/view-item-list-tracker", () => ({
  ViewItemListTracker: () => null,
}));
vi.mock("@/components/marketing/department/department-work-card", () => ({
  DepartmentWorkCard: ({ lot }: { lot: { title: string } }) => <span>{lot.title}</span>,
}));
vi.mock("@/components/marketing/marketing-section", () => ({
  MarketingSection: ({ heading, children }: { heading: string; children: React.ReactNode }) => (
    <section>
      <h2>{heading}</h2>
      {children}
    </section>
  ),
}));

afterEach(cleanup);

const works = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `l${index}`,
    title: `Work ${index}`,
    images: ["a"],
  }));

const renderRow = (count: number) =>
  render(
    <DepartmentRecentlySold
      works={works(count) as never}
      categoryId="c1"
      department="Paintings"
      displayStyle="wall"
      allHref="/results"
    />,
  );

describe("DepartmentRecentlySold", () => {
  it("shows one row of four", () => {
    renderRow(6);
    expect(screen.getByRole("heading", { name: "Recently sold" })).toBeTruthy();
    expect(screen.getAllByText(/^Work /)).toHaveLength(4);
  });

  it("is left out below four works", () => {
    const { container } = renderRow(3);
    expect(container.textContent).toBe("");
  });

  it("lists the four works in a plain grid with no scroll reveal that could hide them", () => {
    const { container } = renderRow(6);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(container.querySelector(".reveal, [data-reveal-init]")).toBeNull();
  });

  it("renders nothing, heading included, when there are no sold works", () => {
    const { container } = renderRow(0);
    expect(container.textContent).toBe("");
  });
});
