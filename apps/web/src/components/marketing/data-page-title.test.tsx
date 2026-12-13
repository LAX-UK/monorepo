import { DataPageTitle } from "@/components/marketing/data-page-title";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("DataPageTitle", () => {
  it("is the plain shared title, lined up with the list beneath it", () => {
    const { container } = render(<DataPageTitle title="Results" />);
    expect(screen.getByRole("heading", { level: 1, name: "Results" })).toBeInTheDocument();
    const header = container.querySelector("header");
    expect(header).toHaveAttribute("data-variant", "plain");
    expect(header).toHaveAttribute("data-align", "start");
    expect(header).toHaveAttribute("data-density", "compact");
  });

  it("puts the trail inside the title, ending at the current page", () => {
    render(
      <DataPageTitle
        title="Results"
        trail={[
          { label: "Home", href: "/" },
          { label: "Results", current: true },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(nav.querySelector("[aria-current='page']")).toHaveTextContent("Results");
  });

  it("shows no trail when none is given or it is empty", () => {
    const { rerender } = render(<DataPageTitle title="Results" />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    rerender(<DataPageTitle title="Results" trail={[]} />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows the subtitle, one fact line and the actions when given", () => {
    render(
      <DataPageTitle
        title="Search lots"
        subtitle="Browse lots."
        meta="12 lots"
        actions={<p>Quiet line</p>}
      />,
    );
    expect(screen.getByText("Browse lots.")).toBeInTheDocument();
    expect(screen.getByText("12 lots")).toBeInTheDocument();
    expect(screen.getByText("Quiet line")).toBeInTheDocument();
  });

  it("leaves out an empty fact line", () => {
    const { container } = render(<DataPageTitle title="Search lots" meta={null} />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(container.querySelectorAll("header p")).toHaveLength(0);
  });
});
