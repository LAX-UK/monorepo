import type { LiveNowVM } from "@/lib/home-sections/live-now";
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
  bidding: { kind: "web" as const, registerHref: `/sales/${id}#register-to-bid` },
});
const vm = (n: number, allLive: LiveNowVM["allLive"] = null): LiveNowVM => ({
  cards: ["a", "b", "c"].slice(0, n).map(card),
  allLive,
});
const withCover = (n: number): LiveNowVM => ({
  ...vm(n),
  cards: vm(n).cards.map((c) => ({
    ...c,
    image: { src: "/c.jpg", alt: "", focal: { x: 0.5, y: 0.5 } },
  })),
});

describe("HomeLiveNowSection", () => {
  it("is a row of cards, not tabs: two cards are two columns", () => {
    const { container } = render(
      <HomeLiveNowSection liveNow={vm(2)} signedIn={false} canParticipate />,
    );
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Live now" })).toBeTruthy();
    expect(container.querySelectorAll("[data-sale-card='live']")).toHaveLength(2);
    expect(container.querySelector("ul")?.className).toContain("md:grid-cols-2");
    expect(screen.queryByRole("link", { name: /All live sales/ })).toBeNull();
  });

  it("holds three cards at two columns until 1024px, so each strip tile stays 44px or more", () => {
    const { container } = render(
      <HomeLiveNowSection liveNow={vm(3)} signedIn={false} canParticipate />,
    );
    const list = container.querySelector("ul");
    expect(list?.className).toContain("md:grid-cols-2");
    expect(list?.className).toContain("lg:grid-cols-3");
  });

  it("links the heading to all live sales when there are more than the cards", () => {
    render(
      <HomeLiveNowSection
        liveNow={vm(3, { href: "/sales?tab=live", label: "All live sales (5)" })}
        signedIn={false}
        canParticipate
      />,
    );
    expect(screen.getByRole("link", { name: /All live sales \(5\)/ })).toHaveAttribute(
      "href",
      "/sales?tab=live",
    );
  });

  it("sizes the cover to the number of cards", () => {
    const two = render(
      <HomeLiveNowSection liveNow={withCover(2)} signedIn={false} canParticipate />,
    );
    expect(two.container.querySelector("img")?.getAttribute("sizes")).toBe(
      "(min-width: 768px) 50vw, 100vw",
    );
    two.unmount();
    const three = render(
      <HomeLiveNowSection liveNow={withCover(3)} signedIn={false} canParticipate />,
    );
    expect(three.container.querySelector("img")?.getAttribute("sizes")).toBe(
      "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw",
    );
  });
});
