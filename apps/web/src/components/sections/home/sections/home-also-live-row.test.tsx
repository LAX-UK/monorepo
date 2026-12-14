import type { AlsoLiveRow } from "@/lib/home-sections/also-live";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/marketing-cover/cover-viewer.client", () => ({
  fetchCoverViewer: async () => "anonymous",
}));

import { HomeAlsoLiveRow } from "./home-also-live-row";

afterEach(cleanup);

describe("HomeAlsoLiveRow", () => {
  const row: AlsoLiveRow = {
    id: "s1",
    href: "/sales/winter",
    title: "Winter Evening Sale",
    meta: "In the room and online · 12 lots",
    picture: { kind: "cover", src: "/c.jpg", focal: { x: 0.25, y: 0.75 }, aspect: 1.5 },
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
    roomLine: null,
    pill: null,
    bidding: { kind: "web", registerHref: "/sales/winter#register-to-bid" },
  };
  const renderRow = (over: Partial<AlsoLiveRow> = {}, canParticipate = true, signedIn = false) =>
    render(
      <HomeAlsoLiveRow
        row={{ ...row, ...over }}
        signedIn={signedIn}
        canParticipate={canParticipate}
      />,
    );

  it("names the sale by its one link and offers View lots and Register to bid", () => {
    renderRow();
    expect(screen.getByRole("link", { name: "Winter Evening Sale" })).toHaveAttribute(
      "href",
      "/sales/winter",
    );
    expect(screen.getByText("View lots")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Register to bid/ })).toHaveAttribute(
      "href",
      "/sales/winter#register-to-bid",
    );
  });

  it("shows how the sale is held with its lot count, the close line and the Live badge", () => {
    renderRow();
    expect(screen.getByText("In the room and online · 12 lots")).toBeTruthy();
    expect(screen.getByText("Closes in 2 days")).toBeTruthy();
    expect(screen.getByText("Live")).toBeTruthy();
  });

  it("holds no lot tiles, bid totals, Quick look or heart", () => {
    const { container } = renderRow();
    expect(container.querySelector("[data-lot-preview-strip]")).toBeNull();
    expect(screen.queryByRole("button", { name: /quick look|watch|save/i })).toBeNull();
    expect(screen.queryByText(/£/)).toBeNull();
  });

  it("fills the 4:5 frame with the cover at its focal point", () => {
    const { container } = renderRow();
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toHaveClass("object-cover");
    expect(img).not.toHaveClass("object-contain");
    expect(img.style.objectPosition).toBe("25% 75%");
    expect(container.querySelector(".lax-card-media")).toHaveClass("aspect-[4/5]");
  });

  it("asks for a cover as wide as the frame is tall times its shape", () => {
    const { container } = renderRow();
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("sizes")).toBe(
      "(min-width: 1024px) max(120px, calc(150px * 1.5)), (min-width: 768px) max(96px, calc(120px * 1.5)), max(76px, calc(95px * 1.5))",
    );
  });

  it("keeps the frame width for a lead lot, which is shown whole", () => {
    const { container } = renderRow({ picture: { kind: "lot", src: "/l.jpg", lotId: "l1" } });
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("sizes")).toBe(
      "(min-width: 1024px) 120px, (min-width: 768px) 96px, 76px",
    );
  });

  it("shows a lead lot whole on the mat", () => {
    const { container } = renderRow({ picture: { kind: "lot", src: "/l.jpg", lotId: "l1" } });
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toHaveClass("object-contain", "p-2");
    expect(img.style.objectPosition).toBe("");
  });

  it("lets a long close line wrap, so a date is never cut", () => {
    const { container } = renderRow();
    expect(container.querySelector("[data-sale-row] span.truncate")).toBeNull();
  });

  it("says what an in-room-only sale says on its lot cards, with no clock", () => {
    renderRow({ bidding: { kind: "in-room" }, close: null, roomLine: "In the room · Sat 12 Dec" });
    expect(screen.getByText("In the room · Sat 12 Dec")).toBeTruthy();
    expect(screen.queryByText(/Closes/)).toBeNull();
  });

  it("draws no action slot when there can be no second action", () => {
    const room = renderRow({ bidding: { kind: "in-room" } });
    expect(room.container.querySelector("[data-testid='also-live-action']")).toBeNull();
    room.unmount();
    const staff = renderRow({}, false, true);
    expect(staff.container.querySelector("[data-testid='also-live-action']")).toBeNull();
  });

  it("draws the labelled hatch when the sale has no picture", () => {
    const { container } = renderRow({ picture: { kind: "none" } });
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.querySelector(".lax-card-media")).toHaveClass("aspect-[4/5]");
    expect(screen.getByText("Auction cover")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Winter Evening Sale" })).toBeTruthy();
  });

  it("shows the hatch, without its label, when the cover fails to load", () => {
    const { container } = renderRow();
    const media = container.querySelector(".lax-card-media") as HTMLElement;
    fireEvent.error(media.querySelector("img") as HTMLImageElement); // resized files refused
    fireEvent.error(media.querySelector("img") as HTMLImageElement); // original refused too
    expect(media.querySelector("img")).toBeNull();
    expect(media.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText("Auction cover")).toBeNull();
  });

  it("keeps the one link free of nested controls", () => {
    const { container } = renderRow();
    expect(container.querySelectorAll("article a a, article a button")).toHaveLength(0);
  });

  it("clamps a long title to two lines", () => {
    renderRow({ title: "A very long sale title ".repeat(8) });
    expect(screen.getByRole("heading", { level: 3 })).toHaveClass("line-clamp-2");
  });

  it("sends a sale run on ATG to ATG, in the same tab with the arrow, instead of Register to bid", () => {
    renderRow({
      bidding: { kind: "atg", href: "https://auctions.example/s", label: "Bid on ATG" },
    });
    expect(screen.queryByRole("link", { name: /Register to bid/ })).toBeNull();
    const link = screen.getByRole("link", { name: /Bid on ATG/ });
    expect(link).toHaveAttribute("href", "https://auctions.example/s");
    expect(link).not.toHaveAttribute("target");
    expect(link.textContent).toContain("for Winter Evening Sale");
    expect(link.textContent).not.toContain("new tab");
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the sale's own ATG pill in place of a hand-typed one", () => {
    renderRow({ pill: { label: "Closing now", dot: true } });
    expect(screen.getByText("Closing now")).toBeInTheDocument();
    expect(screen.queryByText("Live on ATG")).toBeNull();
  });

  it("offers View lots alone for an in-room sale and for staff", () => {
    const room = renderRow({ bidding: { kind: "in-room" } });
    expect(screen.queryByRole("link", { name: /Register to bid|Bid on ATG/ })).toBeNull();
    expect(room.container.textContent).toContain("View lots");
    room.unmount();
    const staff = renderRow({}, false, true);
    expect(screen.queryByRole("link", { name: /Register to bid|Bid on ATG/ })).toBeNull();
    expect(staff.container.textContent).toContain("View lots");
  });

  it("says nothing about the close when a sale run on ATG has nothing to say", () => {
    renderRow({ close: null });
    expect(screen.queryByText(/Closes/)).toBeNull();
  });
});
