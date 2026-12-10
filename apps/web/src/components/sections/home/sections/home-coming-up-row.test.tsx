import type { HomeComingUp, HomeComingUpRow } from "@/lib/home-sections/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const remindClicked = vi.fn();

vi.mock("./home-sale-remind", () => ({
  HomeSaleRemind: ({ signedIn, names }: { signedIn: boolean; names: { off: string } }) => (
    <button type="button" onClick={remindClicked}>
      {signedIn ? "Remind me (signed in)" : "Remind me"} · {names.off}
    </button>
  ),
}));

import { HomeComingUpSection } from "./home-coming-up";
import { HomeComingUpRowItem } from "./home-coming-up-row";

afterEach(cleanup);

const row: HomeComingUpRow = {
  id: "s1",
  href: "/sales/winter",
  when: "Thu 24 Dec, 10:00 GMT",
  startsAt: "2026-12-24T10:00:00.000Z",
  picture: { kind: "none" },
  time: null,
  title: "Design, Watches & Clocks",
  meta: "Online and in the room · 6 lots",
  consign: null,
};

describe("HomeComingUpRowItem", () => {
  it("shows the date line, then the title, then how the sale is held", () => {
    render(<HomeComingUpRowItem row={row} signedIn={false} />);
    const date = screen.getByText("Thu 24 Dec, 10:00 GMT");
    const title = screen.getByRole("heading", { level: 3 });
    const meta = screen.getByText("Online and in the room · 6 lots");
    expect(title.textContent).toBe("Design, Watches & Clocks");
    expect(date.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names the start in a <time>", () => {
    const { container } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    expect(container.querySelector("time")?.getAttribute("datetime")).toBe(
      "2026-12-24T10:00:00.000Z",
    );
  });

  it("adds the time left to the date line, after a dot that is not read out", () => {
    const { container, rerender } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    expect(screen.queryByText(/Opens in/)).toBeNull();
    rerender(
      <HomeComingUpRowItem row={{ ...row, time: { text: "Opens in 3 days" } }} signedIn={false} />,
    );
    const time = screen.getByText("Opens in 3 days");
    expect(container.querySelector("p")?.contains(time)).toBe(true);
    const dot = container.querySelector("p [aria-hidden]");
    expect(dot?.textContent).toBe(" · ");
    expect(dot).toHaveClass("hidden", "xl:inline");
  });

  it("draws the sale's picture in the row", () => {
    const { container } = render(
      <HomeComingUpRowItem
        row={{ ...row, picture: { kind: "lot", src: "/lot.jpg", lotId: "l1" } }}
        signedIn={false}
      />,
    );
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  it("has one link, the title, stretched over the whole row", () => {
    const { container } = render(<HomeComingUpRowItem row={row} signedIn={false} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/sales/winter");
    expect(links[0]).toHaveClass("after:absolute", "after:inset-0");
    expect(container.querySelector("article")).toHaveClass("relative");
  });

  it("keeps Remind me its own control above the link layer, named for its sale", () => {
    remindClicked.mockClear();
    render(<HomeComingUpRowItem row={row} signedIn />);
    const remind = screen.getByRole("button", {
      name: "Remind me (signed in) · Remind me about Design, Watches & Clocks",
    });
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
  });
});

describe("HomeComingUpSection", () => {
  const comingUp: HomeComingUp = {
    rows: [row, { ...row, id: "s2", href: "/sales/spring", title: "Spring sale" }],
    seeAll: { href: "/sales", label: "Auction calendar" },
  };

  it("lists a row per sale under the heading, two to a line from 768px", () => {
    const { container } = render(<HomeComingUpSection comingUp={comingUp} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Coming up");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.querySelector("ul")).toHaveClass("grid-cols-1", "md:grid-cols-2");
    expect(screen.getByRole("link", { name: /Auction calendar/ }).getAttribute("href")).toBe(
      "/sales",
    );
  });
});
