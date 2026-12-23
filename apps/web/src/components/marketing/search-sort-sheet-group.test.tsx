import { SearchSortSheetGroup } from "@/components/marketing/search-sort-sheet-group";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();
const onSelect = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/search",
  useSearchParams: () => new URLSearchParams("q=vase"),
}));
vi.mock("@/components/marketing/search-catalog-client", () => ({
  useSearchCatalogPending: () => ({ pending: false, navigate }),
}));

afterEach(() => {
  cleanup();
  navigate.mockClear();
  onSelect.mockClear();
});

describe("SearchSortSheetGroup", () => {
  it("is one named radio group with the current sort chosen", () => {
    render(<SearchSortSheetGroup value="endingAsc" />);
    const group = screen.getByRole("radiogroup", { name: "Sort by" });
    expect(group).toBeTruthy();
    const radios = screen.getAllByRole("radio");
    expect(radios.length).toBeGreaterThan(1);
    expect(radios.filter((radio) => radio.getAttribute("aria-checked") === "true")).toHaveLength(1);
  });

  it("navigates and closes the sheet when another sort is chosen", () => {
    render(<SearchSortSheetGroup value="endingAsc" onSelect={onSelect} />);
    const other = screen
      .getAllByRole("radio")
      .find((radio) => radio.getAttribute("aria-checked") !== "true");
    fireEvent.click(other as HTMLElement);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0]?.[0]).toMatch(/^\/search\?.*offset=0/);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
