import type { AlsoLiveVM } from "@/lib/home-sections/also-live";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/marketing-cover/cover-viewer.client", () => ({
  fetchCoverViewer: async () => "anonymous",
}));

import { HomeAlsoLiveSection } from "./home-also-live-section";

afterEach(cleanup);

const row = (id: string) => ({
  id,
  href: `/sales/${id}`,
  title: `Sale ${id}`,
  meta: "Online · 8 lots",
  picture: { kind: "none" as const },
  close: null,
  roomLine: null,
  pill: null,
  bidding: { kind: "web" as const, registerHref: `/sales/${id}#register-to-bid` },
});
const vm = (n: number, allLive: AlsoLiveVM["allLive"] = null): AlsoLiveVM => ({
  rows: ["a", "b"].slice(0, n).map(row),
  allLive,
});

describe("HomeAlsoLiveSection", () => {
  it("is a list of compact rows under an Also live heading, two columns from 768px", () => {
    const { container } = render(
      <HomeAlsoLiveSection alsoLive={vm(2)} signedIn={false} canParticipate />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Also live" })).toBeTruthy();
    expect(container.querySelectorAll("[data-sale-row]")).toHaveLength(2);
    const list = container.querySelector("ul");
    expect(list?.className).toContain("grid-cols-1");
    expect(list?.className).toContain("md:grid-cols-2");
    expect(screen.queryByRole("link", { name: /All live sales/ })).toBeNull();
  });

  it("draws one row for one other live sale", () => {
    const { container } = render(
      <HomeAlsoLiveSection alsoLive={vm(1)} signedIn={false} canParticipate />,
    );
    expect(container.querySelectorAll("[data-sale-row]")).toHaveLength(1);
  });

  it("links the heading to all live sales when there are more than the rows", () => {
    render(
      <HomeAlsoLiveSection
        alsoLive={vm(2, { href: "/sales?tab=live", label: "All live sales (4)" })}
        signedIn={false}
        canParticipate
      />,
    );
    expect(screen.getByRole("link", { name: /All live sales \(4\)/ })).toHaveAttribute(
      "href",
      "/sales?tab=live",
    );
  });
});
