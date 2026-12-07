import type { LiveNowVM } from "@/lib/hang/live-now";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeLiveNowSection } from "./home-live-now-section";

const viewers = vi.hoisted(() => ({ byId: {} as Record<string, string> }));
vi.mock("@/lib/marketing-cover/cover-viewer.client", () => ({
  fetchCoverViewer: async (id: string) => viewers.byId[id] ?? "anonymous",
}));

const hang = (id: string) => ({
  kind: "inSale" as const,
  title: "In this sale",
  summary: "3 lots",
  scaleNote: false,
  seeAll: { href: `/sales/${id}`, label: `See all lots of ${id}` },
  works: [],
});
const liveNow: LiveNowVM = {
  defaultSaleId: "a",
  allLive: { href: "/sales?tab=live", label: "All live sales" },
  tabs: ["a", "b", "c"].map((id) => ({
    saleId: id,
    title: `Sale ${id}`,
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
    hang: hang(id),
  })),
};

afterEach(() => {
  cleanup();
  viewers.byId = {};
});

describe("HomeLiveNowSection", () => {
  it("opens a visitor on the lead sale and links to all live sales", () => {
    render(<HomeLiveNowSection liveNow={liveNow} signedIn={false} />);
    const tab = screen.getByRole("tab", { name: "Sale a" });
    expect(tab).toHaveAttribute("aria-selected", "true");
    // The ticking close line describes the tab; it is not part of its name.
    expect(tab.getAttribute("aria-describedby")).toBeTruthy();
    const detail = document.getElementById(tab.getAttribute("aria-describedby") ?? "");
    expect(detail).not.toBeNull();
    expect(detail).not.toHaveAttribute("aria-live");
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getAllByRole("link", { name: "All live sales" })[0]).toHaveAttribute(
      "href",
      "/sales?tab=live",
    );
  });

  it("opens a signed-in bidder on the sale they are registered in", async () => {
    viewers.byId = { c: "approved" };
    render(<HomeLiveNowSection liveNow={liveNow} signedIn />);
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: /Sale c/ })).toHaveAttribute("aria-selected", "true"),
    );
  });

  it("moves between tabs with the arrow keys and keeps one tab stop", () => {
    render(<HomeLiveNowSection liveNow={liveNow} signedIn={false} />);
    const first = screen.getByRole("tab", { name: /Sale a/ });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = screen.getByRole("tab", { name: /Sale b/ });
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(second).toHaveFocus();
    expect(first).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(second, { key: "End" });
    expect(screen.getByRole("tab", { name: /Sale c/ })).toHaveAttribute("aria-selected", "true");
  });
});
