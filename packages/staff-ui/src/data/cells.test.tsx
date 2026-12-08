import { fireEvent, render, screen } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/ui/components/tooltip", () =>
  import("../test/radix-stubs.js").then((m) => m.tooltip),
);

const { PersonCell, PrimaryCell, StackedCell } = await import("./cells.js");

describe("PrimaryCell", () => {
  it("puts the record's picture before its link and second line", () => {
    const { container } = render(
      <PrimaryCell href="/admin/lots/1" thumbnail={{ src: "/lot.jpg" }} secondary="Lot 12">
        Blue Interior
      </PrimaryCell>,
    );
    expect(screen.getByRole("link", { name: "Blue Interior" })).toHaveAttribute(
      "href",
      "/admin/lots/1",
    );
    expect(screen.getByText("Lot 12")).toBeInTheDocument();
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "/lot.jpg");
    // Decorative: the link already names the record.
    expect(img).toHaveAttribute("alt", "");
  });

  it("wraps a title that must be read whole instead of shortening it", () => {
    render(
      <>
        <PrimaryCell secondary="Invoice">
          LAX-BID-INV-0b6a7c1e-1111-4a5b-8c9d-000000000001
        </PrimaryCell>
        <PrimaryCell wrap secondary="Invoice">
          LAX-BID-INV-0b6a7c1e-1111-4a5b-8c9d-000000000002
        </PrimaryCell>
      </>,
    );
    expect(screen.getByText(/0001$/)).toHaveClass("truncate");
    const wrapped = screen.getByText(/0002$/);
    expect(wrapped).not.toHaveClass("truncate");
    expect(wrapped).toHaveClass("whitespace-normal", "break-words");
  });

  it("keeps a wrapped title to two lines and a one-line tap target", () => {
    render(
      <PrimaryCell wrap href="/sales/1">
        A long sale title that wraps beside its badge
      </PrimaryCell>,
    );
    const title = screen.getByText(/A long sale title/);
    expect(title).toHaveClass("line-clamp-2", "min-h-6", "leading-[18px]");
  });

  it("wraps the second line too when the cell wraps, and cuts it otherwise", () => {
    render(
      <>
        <PrimaryCell secondary="Spring Contemporary Evening Sale · Sun 15 Nov">Lot 3</PrimaryCell>
        <PrimaryCell wrap secondary="Modern Masters Online Sale · Mon 16 Nov">
          Lot 4
        </PrimaryCell>
      </>,
    );
    expect(screen.getByText(/Evening Sale/)).toHaveClass("truncate");
    const wrapped = screen.getByText(/Masters Online Sale/);
    expect(wrapped).not.toHaveClass("truncate");
    expect(wrapped).toHaveClass("whitespace-normal", "break-words");
  });

  it("shows a named placeholder when the record has no picture yet", () => {
    render(
      <PrimaryCell thumbnail={{ src: null, missingLabel: "No photos yet" }}>
        Blue Interior
      </PrimaryCell>,
    );
    expect(screen.getByRole("img", { name: "No photos yet placeholder" })).toBeInTheDocument();
  });

  it("shows the hatch, not the crossed-out icon, in the same 32px box", () => {
    const { container } = render(
      <PrimaryCell thumbnail={{ src: null }}>Blue Interior</PrimaryCell>,
    );
    const placeholder = screen.getByRole("img", { name: "No picture yet placeholder" });
    expect(container.querySelector("svg.lucide")).toBeNull();
    expect(container.querySelector("pattern")).toBeTruthy();
    expect(placeholder.parentElement).toHaveClass("size-8", "rounded-staff-xs", "border");
    expect(placeholder.parentElement).not.toHaveClass("border-dashed");
    // No label span over the hatch: the only text is the SVG's own title.
    expect(placeholder.querySelector("span")).toBeNull();
  });

  it("swaps a picture that cannot load for the same hatch", () => {
    const { container } = render(
      <PrimaryCell thumbnail={{ src: "/gone.jpg" }}>Blue Interior</PrimaryCell>,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img[src]")).toBeNull();
    expect(screen.getByRole("img", { name: "No picture yet placeholder" })).toBeInTheDocument();
  });

  it("marks an unread row with a dot, a semibold title and Unread first in its name", () => {
    const { container } = render(
      <PrimaryCell href="/admin/inbox/1" unread thumbnail={{ src: null }} secondary="NB-2041">
        Thames at low tide
      </PrimaryCell>,
    );
    expect(screen.getByRole("link").textContent).toBe("Unread. Thames at low tide");
    expect(container.querySelector(".rounded-full.bg-staff-fg")).not.toBeNull();
  });

  it("keeps the dot's slot empty on a read row, so titles line up", () => {
    const { container } = render(
      <PrimaryCell href="/admin/inbox/1" unread={false}>
        Downs after rain
      </PrimaryCell>,
    );
    expect(screen.getByRole("link").textContent).toBe("Downs after rain");
    expect(container.querySelector(".rounded-full.bg-transparent")).not.toBeNull();
  });
});

describe("StackedCell", () => {
  it("puts the detail under the value, and leaves an empty one out", () => {
    const { rerender, container } = render(
      <StackedCell secondary="Lena Fischer">Northbank Gallery</StackedCell>,
    );
    expect(screen.getByText("Lena Fischer")).toBeInTheDocument();
    rerender(<StackedCell secondary={null}>Private seller</StackedCell>);
    expect(container.querySelectorAll("span span")).toHaveLength(1);
  });
});

describe("PersonCell", () => {
  const Link = ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  );

  it("shows initials at the 12px step, the name as a link and the email under it", () => {
    const { container } = render(
      <PersonCell
        name="Ada Lovelace"
        secondary="ada@example.com"
        href="/admin/clients/1"
        Link={Link}
      />,
    );
    const avatar = container.querySelector('[data-slot="avatar"]');
    expect(avatar).toHaveTextContent("AL");
    expect(avatar).toHaveClass("text-staff-xs");
    expect(avatar).toHaveAttribute("aria-hidden");
    expect(screen.getByRole("link", { name: "Ada Lovelace" })).toHaveAttribute(
      "href",
      "/admin/clients/1",
    );
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("never turns the platform into a person called S", () => {
    const { container } = render(<PersonCell name="System" kind="system" />);
    const avatar = container.querySelector('[data-slot="avatar"]');
    expect(avatar).not.toHaveTextContent("S");
    expect(avatar?.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("System")).toBeInTheDocument();
  });
});
