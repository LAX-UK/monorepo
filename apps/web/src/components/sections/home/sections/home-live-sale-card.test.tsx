import type { HomeLiveCard } from "@/lib/home-sections/live-now";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HomeLiveSaleCard } from "./home-live-sale-card";

afterEach(cleanup);

describe("HomeLiveSaleCard, live state", () => {
  const live: HomeLiveCard = {
    id: "s1",
    href: "/sales/winter",
    title: "Winter Evening Sale",
    meta: "Online · 12 lots",
    image: { src: "/c.jpg", alt: "", focal: { x: 0.5, y: 0.5 } },
    close: {
      text: "Closes in 2 days",
      icon: "clock" as const,
      spec: {
        firstCloseAt: "2026-11-03T12:00:00.000Z",
        zone: "Europe/London",
        deliveryMode: "online" as const,
        inRoomNow: false,
        external: false,
      },
    },
    strip: {
      lots: [1, 2, 3, 4].map((n) => ({
        id: `l${n}`,
        src: `/l${n}.jpg`,
        href: `/lots/l${n}`,
        label: `Lot ${n}, Work ${n}`,
      })),
      moreCount: 8,
    },
    bidding: { kind: "web", registerHref: "/sales/winter#register-to-bid" },
  };
  const renderLive = (card: HomeLiveCard = live, over: { canParticipate?: boolean } = {}) =>
    render(
      <HomeLiveSaleCard
        live={card}
        columns={2}
        signedIn={false}
        canParticipate={over.canParticipate ?? true}
      />,
    );

  it("names the sale by its one link and offers View lots, Register to bid and tile links", () => {
    renderLive();
    expect(screen.getByRole("link", { name: "Winter Evening Sale" })).toHaveAttribute(
      "href",
      "/sales/winter",
    );
    expect(screen.getByText("View lots")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Register to bid/ })).toHaveAttribute(
      "href",
      "/sales/winter#register-to-bid",
    );
    expect(screen.getByRole("link", { name: "Lot 2, Work 2" })).toHaveAttribute("href", "/lots/l2");
    expect(screen.getByText("Closes in 2 days")).toBeTruthy();
    expect(screen.getByText("Online · 12 lots")).toBeTruthy();
  });

  it("has no Quick look, heart or bid totals", () => {
    renderLive();
    expect(screen.queryByRole("button", { name: /quick look|watch|save/i })).toBeNull();
    expect(screen.queryByText(/£/)).toBeNull();
  });

  it("keeps the strip tiles at least 44px: the raised link layer's minimum is not removed", () => {
    const { container } = renderLive();
    const tile = container.querySelector("[data-lot-preview-strip] a")?.parentElement;
    expect(tile).toHaveClass("[&_:is(a,button)]:min-h-11", "[&_:is(a,button)]:min-w-11");
    expect(tile?.className).not.toContain("min-h-0");
  });

  it("clamps a long title to two lines", () => {
    renderLive({ ...live, title: "A very long sale title ".repeat(8) });
    expect(screen.getByRole("heading", { level: 3 })).toHaveClass("line-clamp-2");
  });

  it("puts the Live badge on the cover from 768px, and in the body only below it", () => {
    const { container } = renderLive();
    const cover = container.querySelector(".lax-card-media") as HTMLElement;
    // The cover, and the badge on it, show from 768px.
    expect(cover).toHaveClass("hidden", "md:has-[img]:block");
    expect(cover.textContent).toContain("Live");
    const body = screen.getAllByText("Live").find((el) => !cover.contains(el));
    // The body's badge is what a phone shows, and it hides when the cover takes it.
    expect(body?.closest("[class*='md:group-has-']")).not.toBeNull();
  });

  it("keeps the Live badge in the body at every width when there is no cover", () => {
    const { container } = renderLive({ ...live, image: null });
    const badge = screen.getByText("Live");
    expect(badge.closest("[class~='md:hidden']")).toBeNull();
    // The article's first child is the body, not a cover.
    expect(container.querySelector("[data-sale-card='live']")?.firstElementChild).not.toHaveClass(
      "md:block",
    );
  });

  it("has no cover and no strip on the plain surface", () => {
    const { container } = renderLive({ ...live, image: null, strip: null });
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.querySelector("[data-lot-preview-strip]")).toBeNull();
    expect(screen.getByRole("link", { name: "Winter Evening Sale" })).toBeTruthy();
  });

  it("sends a sale run on ATG to LAX Auctions instead of Register to bid", () => {
    renderLive({ ...live, bidding: { kind: "atg", href: "https://auctions.example/s" } });
    expect(screen.queryByRole("link", { name: /Register to bid/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Bid on LAX Auctions/ })).toHaveAttribute(
      "href",
      "https://auctions.example/s",
    );
  });

  it("opens LAX Auctions in a new tab, with the external icon and a spoken note", () => {
    const { container } = renderLive({
      ...live,
      bidding: { kind: "atg", href: "https://auctions.example/s" },
    });
    const link = screen.getByRole("link", { name: /Bid on LAX Auctions/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.textContent).toContain("(opens in a new tab)");
    expect(link.textContent).toContain("for Winter Evening Sale");
    expect(container.querySelector("a[href='https://auctions.example/s'] svg")).toBeTruthy();
  });

  it("collapses a cover that fails to load to the no-cover card", () => {
    const { container } = renderLive();
    const cover = container.querySelector(".lax-card-media") as HTMLElement;
    fireEvent.error(cover.querySelector("img") as HTMLImageElement); // resized files refused
    fireEvent.error(cover.querySelector("img") as HTMLImageElement); // original refused too
    expect(cover.querySelector("img")).toBeNull();
    // The empty cover is hidden unless a picture is in it, and the body's badge no longer yields to it.
    expect(cover.className).toContain("md:has-[img]:block");
    expect(cover.className).not.toContain("md:block");
    const bodyBadge = screen.getAllByText("Live").find((el) => !cover.contains(el));
    expect(bodyBadge?.closest("[class*='group-has']")?.className).toContain(
      "md:group-has-[>.lax-card-media_img]/card:hidden",
    );
  });

  it("removes the failed cover's img and leaves nothing in its place, so has-[img] can collapse", () => {
    const { container } = renderLive();
    const cover = container.querySelector(".lax-card-media") as HTMLElement;
    expect(cover.querySelector("img")).toBeTruthy();
    fireEvent.error(cover.querySelector("img") as HTMLImageElement);
    fireEvent.error(cover.querySelector("img") as HTMLImageElement);
    expect(cover.querySelector("img")).toBeNull();
    // No hatched placeholder stands in for it (only the badge remains in the cover).
    expect(cover.querySelector("[data-media-placeholder], svg")).toBeNull();
  });

  it("offers View lots alone for an in-room sale and for staff", () => {
    const room = renderLive({ ...live, bidding: { kind: "in-room" } });
    expect(screen.queryByRole("link", { name: /Register to bid|Bid on LAX/ })).toBeNull();
    expect(room.container.textContent).toContain("View lots");
    room.unmount();
    const staff = render(
      <HomeLiveSaleCard live={live} columns={2} signedIn canParticipate={false} />,
    );
    expect(screen.queryByRole("link", { name: /Register to bid|Bid on LAX/ })).toBeNull();
    expect(staff.container.textContent).toContain("View lots");
  });
});
