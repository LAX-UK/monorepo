import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DetailPageSkeleton as ClientSkeleton } from "../templates/detail-page.js";
import { DetailPageSkeleton } from "./detail-page-skeleton.js";

describe("the loading entry's DetailPageSkeleton", () => {
  it.each([
    [{}],
    [{ withRail: false }],
    [{ withSummary: true }],
    [{ withRail: false, withSummary: true }],
    [{ railWidth: "360px" as const }],
    [{ railWidth: "360px" as const, withSummary: true }],
  ])("draws what the client DetailPageSkeleton draws %j", (props) => {
    expect(render(<DetailPageSkeleton {...props} />).container.innerHTML).toBe(
      render(<ClientSkeleton {...props} />).container.innerHTML,
    );
  });

  it("sets a fixed 360px rail for the order and lead pages, a third of the row otherwise", () => {
    const grid = (props: { railWidth?: "fluid" | "360px"; withRail?: boolean }) =>
      render(<DetailPageSkeleton {...props} />).container.querySelector(".grid")?.className;
    expect(grid({})).toContain("xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]");
    expect(grid({ railWidth: "360px" })).toContain("xl:grid-cols-[minmax(0,1fr)_360px]");
    expect(grid({ railWidth: "360px", withRail: false })).not.toContain("360px");
  });
});
