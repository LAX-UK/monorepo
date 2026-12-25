import type { Lot } from "@auction/types";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ArtistWorksSection } from "./artist-works-section";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: { children: ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/analytics/view-item-list-tracker", () => ({
  ViewItemListTracker: () => null,
}));
vi.mock("@/components/sections/artists/artist-works-grid", () => ({
  ArtistWorksGrid: ({ lots, label }: { lots: Lot[]; label: string }) => (
    <ul aria-label={label}>
      {lots.map((l) => (
        <li key={l.id}>{l.title}</li>
      ))}
    </ul>
  ),
}));
vi.mock("@/components/marketing/artist-watch-toggle", () => ({ ArtistWatchToggle: () => null }));

const lot = (id: string, title: string, winnerId: string | null) =>
  ({ id, title, status: "ended", winnerId }) as unknown as Lot;

const props = {
  artistId: "artist-1",
  artistName: "Henry Lisle",
  profilePath: "/artist/henry-lisle/artist-1",
  currentUserId: null,
  watching: false,
  isAuthenticated: false,
  canParticipate: true,
  watchedLotIds: [],
};

describe("ArtistWorksSection", () => {
  it("lists sold and unsold lots under Past results and counts both", () => {
    render(
      <ArtistWorksSection
        {...props}
        activeTab="results"
        works={{
          onSale: [],
          results: [lot("1", "Sold work", "user-1"), lot("2", "Unsold work", null)],
        }}
      />,
    );
    const list = screen.getByRole("list", { name: "Past results" });
    expect(list).toHaveTextContent("Sold work");
    expect(list).toHaveTextContent("Unsold work");
    expect(screen.getByRole("link", { name: /Past results/ })).toHaveTextContent("2");
  });

  it("shows the results empty state when nothing has ended", () => {
    render(
      <ArtistWorksSection {...props} activeTab="results" works={{ onSale: [], results: [] }} />,
    );
    expect(screen.getByText("No past results for Henry Lisle")).toBeInTheDocument();
    expect(
      screen.getByText("Works offered at lax appear here once their auction has ended."),
    ).toBeInTheDocument();
  });

  it("opens on All with on-sale works first, then past results", () => {
    render(
      <ArtistWorksSection
        {...props}
        activeTab="all"
        works={{
          onSale: [{ ...lot("3", "Live work", null), status: "active" } as unknown as Lot],
          results: [lot("1", "Sold work", "user-1")],
        }}
      />,
    );
    const list = screen.getByRole("list", { name: "All works" });
    expect(list.textContent).toBe("Live workSold work");
    const tabs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(tabs.slice(0, 3)).toEqual([
      "/artist/henry-lisle/artist-1#works",
      "/artist/henry-lisle/artist-1?tab=on-sale#works",
      "/artist/henry-lisle/artist-1?tab=results#works",
    ]);
    expect(screen.getByRole("link", { name: /^All/ })).toHaveTextContent("2");
  });

  it("shows the on-sale empty state on All when the artist has no works", () => {
    render(<ArtistWorksSection {...props} activeTab="all" works={{ onSale: [], results: [] }} />);
    expect(screen.getByText("No works by Henry Lisle are on sale")).toBeInTheDocument();
  });

  it("pages a long tab with real addresses and keeps the full count on the tab", () => {
    const results = Array.from({ length: 30 }, (_, i) => lot(String(i), `Work ${i}`, null));
    render(
      <ArtistWorksSection
        {...props}
        activeTab="results"
        page={2}
        works={{ onSale: [], results }}
      />,
    );
    const list = screen.getByRole("list", { name: "Past results" });
    expect(list.querySelectorAll("li")).toHaveLength(6);
    expect(list).toHaveTextContent("Work 24");
    expect(list).not.toHaveTextContent("Work 23");
    expect(screen.getByRole("link", { name: /Past results/ })).toHaveTextContent("30");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/artist/henry-lisle/artist-1?tab=results#works");
  });

  it("shows no page links when everything fits one page", () => {
    render(
      <ArtistWorksSection
        {...props}
        activeTab="all"
        works={{ onSale: [], results: [lot("1", "Only", null)] }}
      />,
    );
    expect(screen.queryByRole("navigation", { name: "Works pages" })).toBeNull();
  });
});
