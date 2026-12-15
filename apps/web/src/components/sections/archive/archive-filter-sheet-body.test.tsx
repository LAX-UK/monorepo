import { ArchiveFilterSheetBody } from "@/components/sections/archive/archive-filter-sheet-body";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/results",
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("year=2025"),
}));

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe("ArchiveFilterSheetBody", () => {
  it("offers the sort as a named radio group with the default chosen", () => {
    render(<ArchiveFilterSheetBody categories={[]} years={[2025, 2024]} />);
    expect(screen.getByRole("radiogroup", { name: "Sort by" })).toBeTruthy();
    const chosen = screen
      .getAllByRole("radio")
      .filter((radio) => radio.getAttribute("aria-checked") === "true");
    expect(chosen).toHaveLength(1);
  });

  it("keeps the year filter and adds the sort when another sort is chosen", () => {
    const onSelect = vi.fn();
    render(<ArchiveFilterSheetBody categories={[]} years={[2025, 2024]} onSelect={onSelect} />);
    const recent = screen.getAllByRole("radio").find((radio) => radio.id === "archive-sort-recent");
    fireEvent.click(recent as HTMLElement);
    expect(push).toHaveBeenCalledTimes(1);
    const href = String(push.mock.calls[0]?.[0]);
    expect(href).toContain("year=2025");
    expect(href).toContain("sort=recent");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
