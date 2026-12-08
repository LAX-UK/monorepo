// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));

import ArtworksLoading from "./(staff)/artworks/loading";
import FulfilmentLoading from "./(staff)/fulfilment/loading";
import StaffLoading from "./(staff)/loading";
import OrdersLoading from "./(staff)/orders/loading";

afterEach(cleanup);

describe("LAX Admin loading pages", () => {
  it("the segment fallback shows no page title", () => {
    const { container } = render(<StaffLoading />);
    expect(container.querySelector("h1")).toBeNull();
  });

  it.each([
    ["Orders", OrdersLoading, ["Order", "Status", "Buyer", "Sold in", "Total", "Created"]],
    ["Fulfilment", FulfilmentLoading, ["Order", "Status", "Buyer", "Delivery", "Tracking"]],
    [
      "Artworks",
      ArtworksLoading,
      [
        "Image",
        "Title",
        "Run",
        "Edition facts",
        "Edition price",
        "Sold on",
        "Status",
        "Last changed",
      ],
    ],
  ])("%s: the nav label as the title, with the real column headers", (title, Loading, columns) => {
    const { container } = render(<Loading />);
    expect(container.querySelector("h1")?.textContent).toBe(title);
    const headers = [...container.querySelectorAll("th")].map((th) => th.textContent);
    for (const column of columns) expect(headers).toContain(column);
  });
});
