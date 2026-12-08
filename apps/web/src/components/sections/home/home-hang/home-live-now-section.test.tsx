import type { LiveNowVM } from "@/lib/hang/live-now";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/marketing-cover/cover-viewer.client", () => ({
  fetchCoverViewer: async () => "anonymous",
}));

import { HomeLiveNowSection } from "./home-live-now-section";

afterEach(cleanup);

const card = (id: string) => ({
  id,
  href: `/sales/${id}`,
  title: `Sale ${id}`,
  meta: "Online · 8 lots",
  image: null,
  close: null,
  strip: null,
  external: false,
  registerHref: "/register",
});
const vm = (n: number, allLive: LiveNowVM["allLive"] = null): LiveNowVM => ({
  cards: ["a", "b", "c"].slice(0, n).map(card),
  allLive,
});

describe("HomeLiveNowSection", () => {
  it("is a row of cards, not tabs: two cards are two columns", () => {
    const { container } = render(<HomeLiveNowSection liveNow={vm(2)} signedIn={false} />);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Live now" })).toBeTruthy();
    expect(container.querySelectorAll("[data-sale-card='live']")).toHaveLength(2);
    expect(container.querySelector("ul")?.className).toContain("md:grid-cols-2");
    expect(screen.queryByRole("link", { name: /All live sales/ })).toBeNull();
  });

  it("three cards are three columns", () => {
    const { container } = render(<HomeLiveNowSection liveNow={vm(3)} signedIn={false} />);
    expect(container.querySelector("ul")?.className).toContain("md:grid-cols-3");
  });

  it("links the heading to all live sales when there are more than the cards", () => {
    render(
      <HomeLiveNowSection
        liveNow={vm(3, { href: "/sales?tab=live", label: "All live sales (5)" })}
        signedIn={false}
      />,
    );
    expect(screen.getByRole("link", { name: /All live sales \(5\)/ })).toHaveAttribute(
      "href",
      "/sales?tab=live",
    );
  });
});
