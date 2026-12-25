import { existsSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomeLoading from "./(platform)/(dashboard)/loading";
import PlatformLoading from "./(platform)/loading";
import BiddingLoading from "./(platform)/settings/bidding/loading";
import HomePageLoading from "./(platform)/settings/home-page/loading";
import PagePictureLoading from "./(platform)/settings/page-pictures/[page]/loading";
import PagePicturesLoading from "./(platform)/settings/page-pictures/loading";
import SecurityLoading from "./(platform)/settings/security/loading";
import UnlinkedLoading from "./(platform)/settings/unlinked-originals/loading";
import WorksLoading from "./(platform)/works/loading";
import KitLoading from "./(shared)/kit/loading";

describe("Bid admin loading screens", () => {
  it("the fallback shows no title at all, so it is never wrong", () => {
    render(<PlatformLoading />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(document.body.textContent).not.toContain("Loading…");
  });

  it.each([
    ["Bidding", BiddingLoading],
    ["Home page", HomePageLoading],
    ["Page pictures", PagePicturesLoading],
    ["Page picture", PagePictureLoading],
    ["Security", SecurityLoading],
    ["Unlinked originals", UnlinkedLoading],
    ["lax system components", KitLoading],
  ])("%s has its own real title", (title, Loading) => {
    render(<Loading />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Loading…");
  });

  it.each([
    ["Home", HomeLoading],
    ["Works", WorksLoading],
  ])("%s keeps its title while it loads, in the hidden skeleton", (title, Loading) => {
    render(<Loading />);
    expect(
      screen.getByRole("heading", { level: 1, name: title, hidden: true }),
    ).toBeInTheDocument();
  });

  it("the no-access page has no loading file, so the neutral fallback is used", () => {
    expect(existsSync(new URL("./(shared)/no-access/loading.tsx", import.meta.url))).toBe(false);
  });
});
