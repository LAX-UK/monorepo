import type { HomeComingUp, HomeComingUpRow } from "@/lib/home-sections/types";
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

import { HomeComingUpSection } from "./home-coming-up";
import { HomeComingUpRowItem } from "./home-coming-up-row";

afterEach(cleanup);

const row: HomeComingUpRow = {
  id: "s1",
  href: "/sales/winter",
  dateMain: "24 Dec",
  dateSub: "Thu · 10:00 GMT",
  startsAt: "2026-12-24T10:00:00.000Z",
  time: null,
  title: "Design, Watches & Clocks",
  meta: "Online and in the room · 6 lots",
  consign: null,
};

const strip = {
  lots: [1, 2, 3, 4].map((n) => ({ id: `l${n}`, src: `/lot-${n}.jpg` })),
  moreCount: 2,
};

describe("HomeComingUpRowItem", () => {
  it("shows the date large, the weekday and time under it, and the sale beside it", () => {
    render(<HomeComingUpRowItem row={row} signedIn={false} />);
    expect(screen.getByText("24 Dec")).toBeTruthy();
    expect(screen.getByText("Thu · 10:00 GMT")).toBeTruthy();
    expect(screen.getByText("Online and in the room · 6 lots")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Design, Watches & Clocks");
  });

  it("keeps the date on one line, in a <time> that names the start", () => {
    const { container } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    expect(container.querySelector("p")).toHaveClass("whitespace-nowrap");
    expect(container.querySelector("time")?.getAttribute("datetime")).toBe(
      "2026-12-24T10:00:00.000Z",
    );
  });

  it("says how long to go under the meta line, when there is something to say", () => {
    const { rerender } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    expect(screen.queryByText(/Opens in/)).toBeNull();
    rerender(
      <HomeComingUpRowItem row={{ ...row, time: { text: "Opens in 3 days" } }} signedIn={false} />,
    );
    const meta = screen.getByText("Online and in the room · 6 lots");
    const time = screen.getByText("Opens in 3 days");
    expect(meta.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("has one link, the title, stretched over the whole row", () => {
    const { container } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/sales/winter");
    expect(links[0]).toHaveClass("after:absolute", "after:inset-0");
    expect(container.querySelector("article")).toHaveClass("relative");
  });

  it("draws the focus ring around the row, with no lift of its own", () => {
    const { container } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    const card = container.querySelector("article");
    expect(card?.className).toContain("has-[[data-card-link]:focus-visible]:outline-2");
    expect(card).toHaveClass("lax-card");
    expect(card).not.toHaveClass("lax-card-lift");
  });

  it("keeps Remind me its own control above the link layer, and a click on it opens nothing", () => {
    remindClicked.mockClear();
    render(<HomeComingUpRowItem row={row} signedIn />);
    const remind = screen.getByRole("button", { name: "Remind me (signed in)" });
    expect(remind.parentElement).toHaveClass("relative", "z-10");
    expect(remind.closest("a")).toBeNull();
    expect(fireEvent.click(remind)).toBe(true);
    expect(remindClicked).toHaveBeenCalledOnce();
  });

  it("keeps Consign a work a real link above the layer, named for its sale", () => {
    render(
      <HomeComingUpRowItem
        row={{ ...row, consign: { href: "/sell", label: "Consign a work" } }}
        signedIn={false}
      />,
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
    const consign = screen.getByRole("link", { name: /Consign a work/ });
    expect(consign.getAttribute("href")).toBe("/sell");
    expect(consign.textContent).toContain("for Design, Watches & Clocks");
    expect(consign.parentElement).toHaveClass("relative", "z-10");
    // It sits with the sale's text, so Remind me is alone in the last column and lines up.
    const meta = screen.getByText("Online and in the room · 6 lots");
    expect(meta.compareDocumentPosition(consign) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  describe("lot strip", () => {
    it("draws four pictures and the +N tile, on a desktop only", () => {
      const { container } = render(
        <HomeComingUpRowItem row={{ ...row, strip }} signedIn={false} />,
      );
      const thumbs = container.querySelectorAll("[data-lot-preview-thumb] img");
      expect(thumbs).toHaveLength(4);
      for (const img of thumbs) {
        expect(img.getAttribute("alt")).toBe("");
        expect(img.getAttribute("loading")).toBe("lazy");
      }
      expect(container.querySelector("[data-lot-preview-more]")?.textContent).toBe("+2");
      const holder = container.querySelector("[data-lot-preview-strip]")?.parentElement;
      expect(holder).toHaveClass("hidden", "lg:block");
      // It sits inside the row, which keeps one link.
      expect(screen.getAllByRole("link")).toHaveLength(1);
    });

    it("draws no strip and no placeholder without one", () => {
      const { container } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
      expect(container.querySelector("[data-lot-preview-strip]")).toBeNull();
    });
  });
});

describe("HomeComingUpSection", () => {
  const comingUp: HomeComingUp = {
    rows: [row, { ...row, id: "s2", href: "/sales/spring", title: "Spring sale" }],
    seeAll: { href: "/sales", label: "Auction calendar" },
  };

  it("lists a row per sale under the heading, with the Auction calendar link", () => {
    render(<HomeComingUpSection comingUp={comingUp} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Coming up");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Auction calendar/ }).getAttribute("href")).toBe(
      "/sales",
    );
  });
});
