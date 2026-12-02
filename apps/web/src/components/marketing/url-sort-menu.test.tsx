import { UrlSortMenu, sortHref } from "@/components/marketing/url-sort-menu";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/search",
  useSearchParams: () => new URLSearchParams(search),
}));

const options = [
  { value: "endingAsc", label: "Ending soon" },
  { value: "createdDesc", label: "Newest" },
] as const;

beforeEach(() => {
  push.mockClear();
  search = "";
});

describe("sortHref", () => {
  const base = { pathname: "/search", param: "sort", defaultValue: "endingAsc" };

  it("sets the param and keeps the other filters", () => {
    expect(
      sortHref({ ...base, searchParams: new URLSearchParams("q=vase"), value: "createdDesc" }),
    ).toBe("/search?q=vase&sort=createdDesc");
  });

  it("drops the param for the default order", () => {
    expect(
      sortHref({
        ...base,
        searchParams: new URLSearchParams("sort=createdDesc"),
        value: "endingAsc",
      }),
    ).toBe("/search");
  });

  it("resets and clears the params it is told to", () => {
    expect(
      sortHref({
        ...base,
        searchParams: new URLSearchParams("offset=40&page=3"),
        value: "createdDesc",
        resetParams: { offset: "0" },
        clearParams: ["page"],
      }),
    ).toBe("/search?offset=0&sort=createdDesc");
  });
});

describe("UrlSortMenu", () => {
  it("names the order in the address, or the default when there is none or it is unknown", () => {
    search = "sort=createdDesc";
    const { unmount } = render(
      <UrlSortMenu param="sort" options={options} defaultValue="endingAsc" />,
    );
    expect(screen.getByRole("button", { name: "Sort: Newest" })).toBeInTheDocument();
    unmount();

    search = "sort=nonsense";
    render(<UrlSortMenu param="sort" options={options} defaultValue="endingAsc" />);
    expect(screen.getByRole("button", { name: "Sort: Ending soon" })).toBeInTheDocument();
  });

  it("navigates to the chosen order without scrolling", async () => {
    search = "q=vase";
    render(<UrlSortMenu param="sort" options={options} defaultValue="endingAsc" autoOpen />);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Newest" }));
    expect(push).toHaveBeenCalledWith("/search?q=vase&sort=createdDesc", { scroll: false });
  });

  it("uses the page's own pending navigation when given one", async () => {
    const navigate = vi.fn();
    render(
      <UrlSortMenu
        param="sort"
        options={options}
        defaultValue="endingAsc"
        autoOpen
        usePendingNavigation={() => ({ pending: true, navigate })}
      />,
    );
    expect(screen.getByRole("button", { name: "Sort: Ending soon" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Newest" }));
    expect(navigate).toHaveBeenCalledWith("/search?sort=createdDesc");
  });
});
