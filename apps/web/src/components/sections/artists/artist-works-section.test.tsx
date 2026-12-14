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
      screen.getByText("Works offered at LAX appear here once their auction has ended."),
    ).toBeInTheDocument();
  });
});
