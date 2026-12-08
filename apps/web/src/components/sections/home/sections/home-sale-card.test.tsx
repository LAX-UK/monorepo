import type { HomeLiveCard } from "@/lib/home-sections/live-now";
import type { HomeComingUpRow } from "@/lib/home-sections/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const remindClicked = vi.fn();

vi.mock("./home-sale-remind", () => ({
  HomeSaleRemind: ({ signedIn }: { signedIn: boolean }) => (
    <button type="button" onClick={remindClicked}>
      {signedIn ? "Remind me (signed in)" : "Remind me"}
    </button>
  ),
}));

import { HomeSaleCard } from "./home-sale-card";

afterEach(cleanup);

const row: HomeComingUpRow = {
  id: "s1",
  href: "/sales/winter",
  dateMain: "10 Nov",
  dateSub: "Tue · 18:00 GMT",
  title: "Winter Evening Sale",
  meta: "Online · 6 lots",
  typeLabel: "Online",
  lotsLabel: "6 lots",
  image: { src: "/c.jpg", alt: "", focal: { x: 0.25, y: 0.75 } },
  time: { text: "Opens Tue 10 Nov, 18:00 GMT · in 4 days" },
  action: { href: "/sales/winter", label: "Preview" },
};

describe("HomeSaleCard", () => {
  it("shows the cover cropped at the staff focal point, with Preview and Remind me", () => {
    const { container } = render(<HomeSaleCard row={row} variant="feature" signedIn={false} />);
    const img = container.querySelector("img");
    expect(img?.getAttribute("style")).toContain("object-position: 25% 75%");
    expect(screen.getByText("Preview")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remind me" })).toBeTruthy();
    expect(screen.getByText(/in 4 days/)).toBeTruthy();
  });

  it("names resized files for the cover, sized to the card, instead of the uploaded original", () => {
    const remote = {
      ...row,
      image: { ...row.image, src: "https://cdn.example/cover-2400.jpg" },
    } as HomeComingUpRow;
    const feature = render(<HomeSaleCard row={remote} variant="feature" signedIn={false} />);
    const img = feature.container.querySelector("img");
    expect(img?.getAttribute("srcset")).toContain(
      "/_next/image?url=https%3A%2F%2Fcdn.example%2Fcover-2400.jpg&w=640",
    );
    expect(img?.getAttribute("sizes")).toBe("(min-width: 768px) 46vw, 100vw");
    feature.unmount();
    const card = render(<HomeSaleCard row={remote} variant="row" signedIn={false} />);
    expect(card.container.querySelector("img")?.getAttribute("sizes")).toContain("33vw");
  });

  it("collapses a cover that fails to load, as a sale with no cover does", () => {
    const { container } = render(<HomeSaleCard row={row} variant="feature" signedIn />);
    const cover = container.querySelector(".lax-card-media") as HTMLElement;
    fireEvent.error(cover.querySelector("img") as HTMLImageElement);
    fireEvent.error(cover.querySelector("img") as HTMLImageElement);
    expect(cover.querySelector("img")).toBeNull();
    expect(cover.className).toContain("hidden");
    expect(cover.className).toContain("has-[img]:block");
    expect(container.querySelector("article")?.className).toContain("md:max-w-[44rem]");
  });

  it("has no picture and stays compact when the sale has no cover", () => {
    const { container } = render(
      <HomeSaleCard row={{ ...row, image: null }} variant="feature" signedIn />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("article")?.className).toContain("md:max-w-[44rem]");
    expect(screen.getByRole("button", { name: "Remind me (signed in)" })).toBeTruthy();
  });

  describe("whole-card link", () => {
    it.each(["feature", "row"] as const)(
      "%s card has one link, the title, over the card",
      (variant) => {
        const { container } = render(<HomeSaleCard row={row} variant={variant} signedIn={false} />);
        const links = screen.getAllByRole("link");
        expect(links).toHaveLength(1);
        expect(links[0]?.getAttribute("href")).toBe("/sales/winter");
        expect(links[0]?.textContent).toBe("Winter Evening Sale");
        expect(links[0]).toHaveClass("after:absolute", "after:inset-0");
        expect(container.querySelector("article")).toHaveClass("relative");
      },
    );

    it("draws Preview as the primary button, part of the card link and hidden from assistive technology", () => {
      render(<HomeSaleCard row={row} variant="row" signedIn={false} />);
      const cue = screen.getByText("Preview");
      expect(cue.closest("a")).toBeNull();
      expect(cue.getAttribute("aria-hidden")).toBe("true");
      expect(cue.className).toContain("bg-lax-ink");
      // It paints above the link layer (`relative`), so it must not take the click.
      expect(cue).toHaveClass("pointer-events-none");
    });

    it("draws Preview as tall as the raised controls beside it (44px)", () => {
      render(<HomeSaleCard row={row} variant="row" signedIn />);
      expect(screen.getByText("Preview")).toHaveClass("h-lax-control-lg");
      expect(screen.queryByRole("link", { name: /Preview/ })).toBeNull();
    });

    it("keeps Consign a work a real link above the layer when it goes elsewhere", () => {
      const consign = { ...row, action: { href: "/sell", label: "Consign a work" } };
      render(<HomeSaleCard row={consign} variant="row" signedIn={false} />);
      const links = screen.getAllByRole("link");
      expect(links).toHaveLength(2);
      const action = screen.getByRole("link", { name: /Consign a work/ });
      expect(action.getAttribute("href")).toBe("/sell");
      expect(action.parentElement).toHaveClass("relative", "z-10");
      expect(screen.getByRole("link", { name: "Winter Evening Sale" })).toBeTruthy();
    });

    it("keeps Remind me its own control above the layer, and a click on it opens nothing", () => {
      remindClicked.mockClear();
      render(<HomeSaleCard row={row} variant="row" signedIn />);
      const remind = screen.getByRole("button", { name: "Remind me (signed in)" });
      expect(remind.parentElement).toHaveClass("relative", "z-10");
      expect(remind.closest("a")).toBeNull();
      const notPrevented = fireEvent.click(remind);
      expect(remindClicked).toHaveBeenCalledOnce();
      expect(notPrevented).toBe(true);
    });

    it("is a link with no cover too", () => {
      render(<HomeSaleCard row={{ ...row, image: null }} variant="feature" signedIn={false} />);
      expect(screen.getAllByRole("link")).toHaveLength(1);
    });

    it("draws the focus ring around the card, and adds no hover: utility of its own", () => {
      const { container } = render(<HomeSaleCard row={row} variant="row" signedIn={false} />);
      const card = container.querySelector("article");
      expect(card?.className).toContain("has-[[data-card-link]:focus-visible]:outline-2");
      expect(card).toHaveClass("lax-card", "lax-card-lift");
      expect(container.querySelector(".lax-card-media")?.querySelector("img")).toBeTruthy();
      // Tailwind gates `motion-safe:hover:` behind (hover: hover), and the kit's own tokens do the rest.
      expect(card?.className).not.toMatch(/(^|\s)hover:/);
    });
  });
});

describe("HomeSaleCard lot preview strip", () => {
  const strip = {
    lots: [1, 2, 3, 4].map((n) => ({ id: `l${n}`, src: `/lot-${n}.jpg` })),
    moreCount: 8,
  };

  it("draws the strip under the meta line: lazy, alt empty, sized to the thumbnails", () => {
    const { container } = render(
      <HomeSaleCard row={{ ...row, strip }} variant="row" signedIn={false} />,
    );
    const thumbs = container.querySelectorAll("[data-lot-preview-thumb] img");
    expect(thumbs).toHaveLength(4);
    for (const img of thumbs) {
      expect(img.getAttribute("alt")).toBe("");
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.getAttribute("sizes")).toBe(
        "(min-width:1024px) 7vw, (min-width:640px) 12vw, 22vw",
      );
    }
    expect(container.querySelector("[data-lot-preview-more]")?.textContent).toBe("+8");
    const meta = screen.getByText("Online · 6 lots");
    const stripEl = container.querySelector("[data-lot-preview-strip]") as HTMLElement;
    expect(meta.compareDocumentPosition(stripEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It is inside the card, which has one link.
    expect(stripEl.querySelector("a")).toBeNull();
  });

  it("draws no strip, and no placeholder, without one", () => {
    const { container } = render(
      <HomeSaleCard row={{ ...row, strip: null }} variant="row" signedIn={false} />,
    );
    expect(container.querySelector("[data-lot-preview-strip]")).toBeNull();
    const absent = render(<HomeSaleCard row={row} variant="row" signedIn={false} />);
    expect(absent.container.querySelector("[data-lot-preview-strip]")).toBeNull();
  });

  it("shows five thumbnails on a feature card", () => {
    const five = {
      lots: [1, 2, 3, 4, 5].map((n) => ({ id: `l${n}`, src: `/l${n}.jpg` })),
      moreCount: 0,
    };
    const { container } = render(
      <HomeSaleCard row={{ ...row, strip: five }} variant="feature" signedIn={false} />,
    );
    expect(container.querySelectorAll("[data-lot-preview-thumb]")).toHaveLength(5);
  });
});

describe("HomeSaleCard, live state", () => {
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
      <HomeSaleCard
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
    const staff = render(<HomeSaleCard live={live} columns={2} signedIn canParticipate={false} />);
    expect(screen.queryByRole("link", { name: /Register to bid|Bid on LAX/ })).toBeNull();
    expect(staff.container.textContent).toContain("View lots");
  });
});
