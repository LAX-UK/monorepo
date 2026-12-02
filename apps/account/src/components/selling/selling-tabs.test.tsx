// @vitest-environment jsdom
import type { SellingTabVm } from "@/server/domain/selling/selling-routes";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SellingTabs } from "./selling-tabs.client";

const TABS: SellingTabVm[] = [
  { tool: "artworks", label: "Artworks", href: "/account/selling/artworks", current: false },
  { tool: "editions", label: "Editions", href: "/account/selling/editions", current: true },
];

afterEach(cleanup);

describe("SellingTabs", () => {
  it("is a navigation named Selling with one link per tool", () => {
    render(<SellingTabs tabs={TABS} />);
    const nav = screen.getByRole("navigation", { name: "Selling" });
    expect(nav).toBeTruthy();
    expect(screen.getByRole("link", { name: "Artworks" }).getAttribute("href")).toBe(
      "/account/selling/artworks",
    );
  });

  it("marks only the current page with aria-current", () => {
    render(<SellingTabs tabs={TABS} />);
    expect(screen.getByRole("link", { name: "Editions" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Artworks" }).getAttribute("aria-current")).toBeNull();
  });

  it("draws the underline in the kit ink, never the product accent", () => {
    const { container } = render(<SellingTabs tabs={TABS} />);
    expect(container.innerHTML).toContain("after:bg-lax-ink");
    expect(container.innerHTML).not.toContain("product-accent");
  });

  it("shows nothing without tabs", () => {
    const { container } = render(<SellingTabs tabs={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
