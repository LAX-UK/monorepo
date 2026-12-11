// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FilterFieldVm } from "../lib/filter-query";
import { FilterPanelFields, FilterToolbar, appliedFilters } from "./filter-toolbar.client";

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fields: FilterFieldVm[] = [
  {
    name: "product",
    label: "Product",
    value: "bid",
    options: [
      { value: "bid", label: "lax bid" },
      { value: "shop", label: "lax shop" },
    ],
  },
  { name: "artist", label: "Artist", value: "", options: [] },
  {
    name: "year",
    label: "Year acquired",
    value: "",
    chipPrefix: "Acquired in",
    options: [{ value: "2026", label: "2026" }],
  },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FilterPanelFields", () => {
  it("gives each group a heading that labels its group, with Any first", () => {
    render(<FilterPanelFields fields={fields} onChoose={() => {}} />);
    const group = screen.getByRole("group", { name: "Product" });
    const labels = within(group)
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(labels).toEqual(["Any", "lax bid", "lax shop"]);
  });

  it("marks the current option as pressed", () => {
    render(<FilterPanelFields fields={fields} onChoose={() => {}} />);
    expect(screen.getByRole("button", { name: "lax bid" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "lax shop" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("leaves out a group with nothing to choose from", () => {
    render(<FilterPanelFields fields={fields} onChoose={() => {}} />);
    expect(screen.queryByText("Artist")).toBeNull();
  });

  it("chooses a value, and clears the filter when Any is chosen", () => {
    const onChoose = vi.fn();
    render(<FilterPanelFields fields={fields} onChoose={onChoose} />);
    fireEvent.click(screen.getByRole("button", { name: "lax shop" }));
    expect(onChoose).toHaveBeenLastCalledWith("product", "shop");
    fireEvent.click(within(screen.getByRole("group", { name: "Product" })).getByText("Any"));
    expect(onChoose).toHaveBeenLastCalledWith("product", "");
  });
});

describe("appliedFilters", () => {
  it("names each applied filter by its group", () => {
    expect(appliedFilters(fields)).toEqual([{ id: "product", label: "Product: lax bid" }]);
  });

  it("prefixes a filter whose option is unclear on its own", () => {
    expect(appliedFilters([{ ...(fields[2] as FilterFieldVm), value: "2026" }])).toEqual([
      { id: "year", label: "Year acquired: Acquired in 2026" },
    ]);
  });

  it("is empty when nothing is applied", () => {
    expect(appliedFilters(fields.map((f) => ({ ...f, value: "" })))).toEqual([]);
  });
});

describe("FilterToolbar", () => {
  const props = {
    action: "/account/portfolio",
    noun: "works",
    search: { name: "q", label: "Search works", placeholder: "Search works", value: "" },
    fields,
    shown: 3,
    total: 12,
  };

  it("shows the search, the applied count on Filter and the applied chips", () => {
    render(<FilterToolbar {...props} />);
    expect(screen.getByRole("search")).toBeTruthy();
    expect(screen.getByRole("searchbox", { name: "Search works" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Filter/ }).textContent).toContain("1");
    expect(screen.getByRole("button", { name: "Remove filter Product: lax bid" })).toBeTruthy();
    expect(screen.getByText("Showing 3 of 12 works")).toBeTruthy();
  });

  it("removes a filter through the URL query", () => {
    render(<FilterToolbar {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter Product: lax bid" }));
    expect(router.push).toHaveBeenCalledWith("/account/portfolio", { scroll: false });
  });

  it("opens the filter sheet and offers the number of results", () => {
    render(<FilterToolbar {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Show results (3)" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "lax shop" }));
    expect(router.push).toHaveBeenCalledWith("/account/portfolio?product=shop", {
      scroll: false,
    });
  });

  it("searches on Enter without a reload", () => {
    render(<FilterToolbar {...props} />);
    const box = screen.getByRole("searchbox", { name: "Search works" });
    fireEvent.change(box, { target: { value: "sea" } });
    fireEvent.submit(screen.getByRole("search"));
    expect(router.push).toHaveBeenCalledWith("/account/portfolio?product=bid&q=sea", {
      scroll: false,
    });
  });

  it("uses the supplied count text", () => {
    render(<FilterToolbar {...props} countText="Showing 3 of 12 editions" />);
    expect(screen.getByText("Showing 3 of 12 editions")).toBeTruthy();
  });
});
