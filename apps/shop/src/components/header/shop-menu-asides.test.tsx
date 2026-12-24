/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { buildShopMenuAsides } from "./shop-menu-asides";

const resolveImage = (url: string) => url;
const tile = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Title ${id}`,
  href: `/categories/${id}`,
  picture: { kind: "cover" as const, url: `https://img.example/${id}.jpg` },
  line: null,
  ...over,
});

afterEach(cleanup);

describe("buildShopMenuAsides", () => {
  it("has an entry only for a menu with tiles", () => {
    expect(
      Object.keys(buildShopMenuAsides({ editions: null, artists: null }, resolveImage)),
    ).toEqual([]);
    expect(
      Object.keys(buildShopMenuAsides({ editions: [tile("a")], artists: null }, resolveImage)),
    ).toEqual(["editions"]);
  });

  it("draws a labelled list of one link per tile, with hidden pictures and menu link marks", () => {
    const { editions } = buildShopMenuAsides(
      { editions: [tile("a"), tile("b", { picture: { kind: "none" } })], artists: null },
      resolveImage,
    );
    render(editions);
    const list = screen.getByRole("list", { name: "Categories" });
    expect(screen.getByRole("heading", { level: 3, name: "Categories" })).toBeTruthy();
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Title a", "Title b"]);
    for (const link of links) expect(link.hasAttribute("data-megamenu-link")).toBe(true);
    expect(list.querySelector("img")).toBeNull();
    const pictures = list.querySelectorAll("[data-tile-picture]");
    expect(pictures).toHaveLength(1);
    expect(pictures[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(pictures[0]?.getAttribute("style")).toContain("/_next/image?url=");
  });

  it("shows the artist's line and a work whole on the mat", () => {
    const { artists } = buildShopMenuAsides(
      {
        editions: null,
        artists: [
          tile("x", {
            href: "/artists/x",
            line: "Printmaker",
            picture: { kind: "work", url: "https://img.example/w.jpg" },
          }),
        ],
      },
      resolveImage,
    );
    const { container } = render(artists);
    expect(screen.getByRole("list", { name: "Artists" })).toBeTruthy();
    expect(screen.getByText("Printmaker")).toBeTruthy();
    expect(container.querySelector('[data-tile-picture="contain"]')).not.toBeNull();
  });

  it("draws no picture request for a picture the image route cannot resize", () => {
    const { editions } = buildShopMenuAsides(
      {
        editions: [tile("a", { picture: { kind: "cover", url: "data:image/png;base64,AAAA" } })],
        artists: null,
      },
      resolveImage,
    );
    const { container } = render(editions);
    expect(container.querySelector("[data-tile-picture]")).toBeNull();
  });
});
