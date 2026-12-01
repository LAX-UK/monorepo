import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DropdownMenu, DropdownMenuTrigger } from "../components/ui/dropdown-menu.js";
import { FilterChip, FilterChipLink, RemovableFilterChip } from "./filter-chip.js";

describe("FilterChip", () => {
  it("is a 36px pill that the kit grows to 44px under a finger, on lax tokens", () => {
    render(<FilterChip>Paintings</FilterChip>);
    const chip = screen.getByRole("button", { name: "Paintings" });
    expect(chip.className).toContain("rounded-lax-pill");
    expect(chip.className).toContain("h-lax-control-md");
    expect(chip.className).toContain("lax-target");
    expect(chip.className).toContain("text-lax-14");
    expect(chip.className).toContain("lax-focus");
    expect(chip.className).toContain("border-lax-line-strong");
  });

  it("reports the toggle with aria-pressed and draws the ink edge when selected", () => {
    const { rerender } = render(<FilterChip>Prints</FilterChip>);
    expect(screen.getByRole("button", { name: "Prints" })).toHaveAttribute("aria-pressed", "false");
    rerender(<FilterChip selected>Prints</FilterChip>);
    const chip = screen.getByRole("button", { name: "Prints" });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip.className).toContain("border-lax-ink");
    expect(chip.className).toContain("lax-overlay-selected");
    expect(chip.className).toContain("font-semibold");
  });

  it("draws unavailable as dashed and quiet, never faded, and cannot be pressed", () => {
    const onClick = vi.fn();
    render(
      <FilterChip unavailable onClick={onClick}>
        2024
      </FilterChip>,
    );
    const chip = screen.getByRole("button", { name: "2024" });
    expect(chip).toBeDisabled();
    expect(chip.className).toContain("border-dashed");
    expect(chip.className).toContain("text-lax-subtle");
    expect(chip.className).not.toMatch(/opacity/);
    fireEvent.click(chip);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("adds a chevron for a menu trigger and leaves aria-pressed off", () => {
    render(<FilterChip menu>Location</FilterChip>);
    const chip = screen.getByRole("button", { name: "Location" });
    expect(chip).not.toHaveAttribute("aria-pressed");
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("takes aria-haspopup and aria-expanded from a menu trigger it is rendered as", () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <FilterChip menu>Department</FilterChip>
        </DropdownMenuTrigger>
      </DropdownMenu>,
    );
    const chip = screen.getByRole("button", { name: "Department" });
    expect(chip).toHaveAttribute("aria-haspopup", "menu");
    expect(chip).toHaveAttribute("aria-expanded", "false");
  });

  it("ignores presses while pending and says it is busy", () => {
    const onClick = vi.fn();
    render(
      <FilterChip pending onClick={onClick}>
        2026
      </FilterChip>,
    );
    const chip = screen.getByRole("button", { name: "2026" });
    expect(chip).toHaveAttribute("aria-busy", "true");
    fireEvent.click(chip);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("draws the full-width list row for filter sheets", () => {
    render(<FilterChip layout="row">Live</FilterChip>);
    const chip = screen.getByRole("button", { name: "Live" });
    expect(chip.className).toContain("w-full");
    expect(chip.className).not.toContain("rounded-lax-pill");
  });
});

describe("FilterChipLink", () => {
  it("marks the selected link with aria-current and never aria-pressed", () => {
    render(
      <FilterChipLink href="/search?status=active" selected>
        Live
      </FilterChipLink>,
    );
    const link = screen.getByRole("link", { name: "Live" });
    expect(link).toHaveAttribute("href", "/search?status=active");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link).not.toHaveAttribute("aria-pressed");
  });

  it("has no aria-current when not selected", () => {
    render(<FilterChipLink href="/x">Ended</FilterChipLink>);
    expect(screen.getByRole("link", { name: "Ended" })).not.toHaveAttribute("aria-current");
  });

  it("renders an unavailable link as a non-interactive element", () => {
    render(
      <FilterChipLink href="/x" unavailable>
        Sold
      </FilterChipLink>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Sold").parentElement).toHaveAttribute("aria-disabled", "true");
  });

  it("uses the app's link component when given", () => {
    const Custom = ({ href, children, ...rest }: React.ComponentProps<"a">) => (
      <a href={href} data-custom="" {...rest}>
        {children}
      </a>
    );
    render(
      <FilterChipLink href="/y" Link={Custom}>
        Go
      </FilterChipLink>,
    );
    expect(screen.getByRole("link", { name: "Go" })).toHaveAttribute("data-custom");
  });
});

describe("RemovableFilterChip", () => {
  it("is one button named Remove <label> that removes the filter", () => {
    const onRemove = vi.fn();
    render(<RemovableFilterChip label="Paintings" onRemove={onRemove} />);
    const chip = screen.getByRole("button", { name: "Remove Paintings" });
    expect(chip).toHaveTextContent("Paintings");
    fireEvent.click(chip);
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("ignores presses while pending and says it is busy", () => {
    const onRemove = vi.fn();
    render(<RemovableFilterChip label="Paintings" pending onRemove={onRemove} />);
    const chip = screen.getByRole("button", { name: "Remove Paintings" });
    expect(chip).toHaveAttribute("aria-busy", "true");
    fireEvent.click(chip);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("can be a link to the removed state", () => {
    render(<RemovableFilterChip label="2026" href="/results" />);
    expect(screen.getByRole("link", { name: "Remove 2026" })).toHaveAttribute("href", "/results");
  });
});
