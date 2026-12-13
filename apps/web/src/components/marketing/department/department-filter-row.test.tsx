import { parseDepartmentListing } from "@/lib/departments/department-listing";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentFilterRow } from "./department-filter-row";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const PATH = "/departments/paintings";
const counts = { "on-sale": 12, upcoming: 3, past: null };

describe("DepartmentFilterRow", () => {
  it("shows each view as a link with its count, the current one marked", () => {
    render(
      <DepartmentFilterRow path={PATH} listing={parseDepartmentListing({})} counts={counts} />,
    );
    const onSale = screen.getByRole("link", { name: /On sale/ });
    expect(onSale.getAttribute("aria-current")).toBe("page");
    expect(onSale.getAttribute("href")).toBe(PATH);
    expect(onSale.textContent).toContain("12");
    expect(screen.getByRole("link", { name: /Upcoming/ }).getAttribute("href")).toBe(
      `${PATH}?status=upcoming`,
    );
    // An unknown count is left off rather than shown as 0.
    expect(screen.getByRole("link", { name: "Past" }).textContent).toBe("Past");
  });

  it("offers the 24 hour pill on sale only, and toggles it", () => {
    const { rerender } = render(
      <DepartmentFilterRow path={PATH} listing={parseDepartmentListing({})} counts={counts} />,
    );
    expect(screen.getByRole("link", { name: "Closing in 24 hours" }).getAttribute("href")).toBe(
      `${PATH}?ending=24h`,
    );
    rerender(
      <DepartmentFilterRow
        path={PATH}
        listing={parseDepartmentListing({ ending: "24h" })}
        counts={counts}
      />,
    );
    const pill = screen.getByRole("link", { name: "Closing in 24 hours" });
    expect(pill.getAttribute("aria-current")).toBe("page");
    expect(pill.getAttribute("href")).toBe(PATH);

    rerender(
      <DepartmentFilterRow
        path={PATH}
        listing={parseDepartmentListing({ status: "past" })}
        counts={counts}
      />,
    );
    expect(screen.queryByRole("link", { name: "Closing in 24 hours" })).toBeNull();
  });

  it("offers the sorts of the chosen view", () => {
    render(
      <DepartmentFilterRow
        path={PATH}
        listing={parseDepartmentListing({ status: "past" })}
        counts={counts}
      />,
    );
    expect(screen.getByRole("link", { name: "Highest price" }).getAttribute("href")).toBe(
      `${PATH}?status=past&sort=hammerDesc`,
    );
    expect(screen.queryByRole("link", { name: "Ending soon" })).toBeNull();
  });

  it("keeps the pill and the sorts in one group of chips beside the segmented control", () => {
    const { container } = render(
      <DepartmentFilterRow path={PATH} listing={parseDepartmentListing({})} counts={counts} />,
    );
    const group = container.querySelector("fieldset");
    expect(group?.querySelector("legend")?.textContent).toBe("Filter and sort");
    const labels = Array.from(group?.querySelectorAll("a") ?? []).map((a) => a.textContent);
    expect(labels[0]).toBe("Closing in 24 hours");
    expect(labels.length).toBeGreaterThan(2);
    expect(container.querySelectorAll("fieldset")).toHaveLength(1);
  });
});
